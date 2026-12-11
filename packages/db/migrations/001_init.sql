-- 001_init: core schema, tenant isolation (RLS), insert-only audit log.
-- Runs as role aisos_owner. The application connects as aisos_app (no BYPASSRLS, not table owner),
-- so every tenant table below is filtered by app.org_id. The app role is never granted DELETE:
-- data is archived, not deleted.

-- ---------- Global (non-tenant) tables ----------
create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null,
  password_hash text not null,
  totp_secret_enc text,
  totp_enabled boolean not null default false,
  is_platform_admin boolean not null default false,
  status text not null default 'active' check (status in ('active', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index users_email_uq on users (lower(email));

create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  token_hash text not null unique,
  mfa_pending boolean not null default false,
  ip text,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index sessions_user_idx on sessions (user_id);

create table platform_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  secret_enc text,
  updated_at timestamptz not null default now(),
  updated_by uuid references users(id)
);

create table platform_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references users(id),
  action text not null,
  data jsonb not null default '{}'::jsonb,
  ip text,
  created_at timestamptz not null default now()
);

-- ---------- Tenant tables ----------
create table orgs (
  id uuid primary key,
  name text not null,
  dek_wrapped text not null,
  autopilot_stopped boolean not null default false,
  autopilot_stopped_reason text,
  created_at timestamptz not null default now()
);

create table memberships (
  org_id uuid not null references orgs(id),
  user_id uuid not null references users(id),
  role text not null check (role in ('owner', 'admin', 'manager', 'editor', 'reviewer', 'analyst')),
  status text not null default 'active' check (status in ('active', 'removed')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id),
  name text not null,
  industry text,
  website text,
  country text,
  timezone text not null default 'UTC',
  default_language text not null default 'en',
  operating_mode text not null default 'manual' check (operating_mode in ('manual', 'assisted', 'autonomous')),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index workspaces_org_idx on workspaces (org_id);

create table brand_profiles (
  workspace_id uuid primary key references workspaces(id),
  org_id uuid not null references orgs(id),
  tagline text,
  description text,
  voice text,
  audience text,
  colors jsonb not null default '[]'::jsonb,
  fonts jsonb not null default '[]'::jsonb,
  languages text[] not null default '{}',
  do_say text[] not null default '{}',
  dont_say text[] not null default '{}',
  logo_asset_id uuid,
  updated_at timestamptz not null default now()
);

create table kb_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id),
  workspace_id uuid not null references workspaces(id),
  kind text not null check (kind in ('fact', 'service', 'product', 'price', 'faq', 'policy', 'location', 'contact', 'other')),
  title text not null,
  content text not null,
  source_url text,
  verified boolean not null default false,
  verified_by uuid references users(id),
  verified_at timestamptz,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index kb_items_ws_idx on kb_items (workspace_id);

create table media_assets (
  id uuid primary key,
  org_id uuid not null references orgs(id),
  workspace_id uuid not null references workspaces(id),
  filename text not null,
  mime text not null,
  kind text not null check (kind in ('video', 'image', 'audio')),
  size_bytes bigint not null,
  sha256 text not null,
  storage_key text not null,
  license text,
  source_url text,
  tags text[] not null default '{}',
  metadata jsonb not null default '{}'::jsonb,
  probe_status text not null default 'pending' check (probe_status in ('pending', 'done', 'failed')),
  probe_error text,
  status text not null default 'active' check (status in ('active', 'archived')),
  uploaded_by uuid references users(id),
  created_at timestamptz not null default now()
);
create index media_assets_ws_idx on media_assets (workspace_id, created_at desc);

create table social_accounts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id),
  workspace_id uuid not null references workspaces(id),
  provider text not null,
  external_id text not null,
  display_name text,
  scopes text[] not null default '{}',
  token_enc text,
  refresh_enc text,
  expires_at timestamptz,
  capabilities jsonb not null default '{}'::jsonb,
  status text not null default 'connected' check (status in ('connected', 'needs_reconnect', 'disconnected')),
  status_message text,
  connected_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, provider, external_id)
);

create table ai_providers (
  id uuid primary key,
  org_id uuid not null references orgs(id),
  kind text not null check (kind in ('anthropic', 'gemini', 'openai', 'deepseek', 'ollama', 'openai_compatible')),
  label text not null,
  base_url text not null,
  api_key_enc text,
  default_model text not null,
  fallback_models text[] not null default '{}',
  priority int not null default 100,
  enabled boolean not null default true,
  monthly_budget_usd numeric(12, 2),
  price_input_per_m numeric(12, 4) not null default 0,
  price_output_per_m numeric(12, 4) not null default 0,
  last_test_at timestamptz,
  last_test_ok boolean,
  last_test_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table ai_usage (
  id bigint generated always as identity primary key,
  org_id uuid not null references orgs(id),
  workspace_id uuid references workspaces(id),
  provider_id uuid references ai_providers(id),
  model text not null,
  purpose text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  ok boolean not null default true,
  error text,
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index ai_usage_org_idx on ai_usage (org_id, created_at desc);

create table job_runs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id),
  queue text not null,
  job_type text not null,
  bull_job_id text,
  target_type text,
  target_id text,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed', 'paused')),
  attempts int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index job_runs_org_idx on job_runs (org_id, created_at desc);

create table audit_log (
  id bigint generated always as identity primary key,
  org_id uuid not null references orgs(id),
  actor_type text not null check (actor_type in ('user', 'agent', 'system')),
  actor_id text,
  action text not null,
  target_type text,
  target_id text,
  data jsonb not null default '{}'::jsonb,
  ip text,
  created_at timestamptz not null,
  prev_hash text not null,
  hash text not null
);
create index audit_log_org_idx on audit_log (org_id, id desc);

-- ---------- Row-level security ----------
create or replace function app_org() returns uuid language sql stable as $$
  select nullif(current_setting('app.org_id', true), '')::uuid
$$;

alter table orgs enable row level security;
create policy tenant_isolation on orgs using (id = app_org()) with check (id = app_org());

do $$
declare t text;
begin
  foreach t in array array['memberships','workspaces','brand_profiles','kb_items','media_assets',
                           'social_accounts','ai_providers','ai_usage','job_runs','audit_log']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (org_id = app_org()) with check (org_id = app_org())', t);
  end loop;
end $$;

-- Cross-tenant lookups the app genuinely needs, exposed as narrow SECURITY DEFINER functions.
create or replace function user_orgs(p_user uuid)
returns table (org_id uuid, org_name text, role text, autopilot_stopped boolean)
language sql stable security definer set search_path = public as $$
  select o.id, o.name, m.role, o.autopilot_stopped
  from memberships m join orgs o on o.id = m.org_id
  where m.user_id = p_user and m.status = 'active'
  order by o.created_at
$$;

create or replace function due_token_refresh(p_within interval)
returns table (org_id uuid, account_id uuid, provider text)
language sql stable security definer set search_path = public as $$
  select s.org_id, s.id, s.provider from social_accounts s
  where s.status = 'connected' and s.expires_at is not null and s.expires_at < now() + p_within
$$;

-- ---------- Grants ----------
grant usage on schema public to aisos_app;
grant select, insert, update on users, sessions, platform_settings to aisos_app;
grant select, insert on platform_audit_log to aisos_app;
grant select, insert, update on orgs, memberships, workspaces, brand_profiles, kb_items, media_assets,
  social_accounts, ai_providers, job_runs to aisos_app;
grant select, insert on ai_usage, audit_log to aisos_app;
grant usage on all sequences in schema public to aisos_app;
grant execute on function app_org(), user_orgs(uuid), due_token_refresh(interval) to aisos_app;
revoke execute on function user_orgs(uuid), due_token_refresh(interval) from public;
grant execute on function user_orgs(uuid), due_token_refresh(interval) to aisos_app;
