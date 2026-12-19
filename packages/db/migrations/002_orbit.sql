-- 002_orbit: free mode, AI routing, campaigns, posts, approvals, designs, notifications, company-scoped roles.
-- Same rules as 001: every tenant table has RLS on app.org_id and the app role never gets DELETE.

-- ---------- Organisation switches (safe defaults) ----------
alter table orgs
  add column free_mode boolean not null default true,
  add column publishing_enabled boolean not null default false,
  add column monthly_ai_budget_usd numeric(12, 2);

-- ---------- Roles: 9 roles, optionally limited to chosen companies ----------
alter table memberships drop constraint memberships_role_check;
alter table memberships add constraint memberships_role_check
  check (role in ('owner', 'admin', 'manager', 'editor', 'designer', 'video_editor', 'reviewer', 'client', 'analyst'));
alter table memberships add column workspace_ids uuid[]; -- null = every company

drop function user_orgs(uuid);
create function user_orgs(p_user uuid)
returns table (org_id uuid, org_name text, role text, autopilot_stopped boolean, workspace_ids uuid[], free_mode boolean, publishing_enabled boolean)
language sql stable security definer set search_path = public as $$
  select o.id, o.name, m.role, o.autopilot_stopped, m.workspace_ids, o.free_mode, o.publishing_enabled
  from memberships m join orgs o on o.id = m.org_id
  where m.user_id = p_user and m.status = 'active'
  order by o.created_at
$$;

-- ---------- AI providers ----------
alter table ai_providers drop constraint ai_providers_kind_check;
alter table ai_providers
  add column tier text not null default 'paid' check (tier in ('free_quota', 'paid', 'local')),
  add column image_model text,
  add column price_per_image numeric(12, 5) not null default 0,
  add column workspace_id uuid references workspaces(id), -- null = shared by all companies
  add column daily_request_limit int,
  add column cooldown_until timestamptz,
  add column last_limits jsonb not null default '{}'::jsonb,
  add column models jsonb not null default '[]'::jsonb,
  add column archived_at timestamptz;
-- Providers that existed before tiers: only local ones are known to cost nothing.
update ai_providers set tier = 'local' where kind = 'ollama';
alter table ai_usage add column images int not null default 0;

create table ai_task_routes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id),
  workspace_id uuid references workspaces(id),
  task text not null,
  provider_id uuid references ai_providers(id), -- null = automatic
  model text,
  updated_at timestamptz not null default now()
);
create unique index ai_task_routes_uq on ai_task_routes (org_id, coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid), task);

-- ---------- Brand kit ----------
alter table brand_profiles
  add column contact jsonb not null default '{}'::jsonb,
  add column social_links jsonb not null default '{}'::jsonb,
  add column services text[] not null default '{}',
  add column hashtags text[] not null default '{}',
  add column ctas text[] not null default '{}',
  add column style_notes text,
  add column design_style text not null default 'corporate',
  add column logo_light_asset_id uuid, -- logo for dark backgrounds
  add column icon_asset_id uuid;
alter table workspaces add column content_policy text not null default 'general' check (content_policy in ('general', 'healthcare', 'news'));

-- ---------- Media ----------
alter table media_assets drop constraint media_assets_kind_check;
alter table media_assets add constraint media_assets_kind_check check (kind in ('video', 'image', 'audio', 'font', 'document'));
alter table media_assets add column origin text not null default 'upload' check (origin in ('upload', 'ai', 'stock', 'edit', 'export', 'site'));
create index media_assets_tags_idx on media_assets using gin (tags);

-- ---------- Jobs ----------
alter table job_runs
  add column progress int not null default 0,
  add column stage text,
  add column payload jsonb not null default '{}'::jsonb,
  add column result jsonb,
  add column workspace_id uuid references workspaces(id),
  add column created_by uuid references users(id);

-- ---------- Campaigns and posts ----------
create table campaigns (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id),
  workspace_id uuid not null references workspaces(id),
  name text not null,
  brief text not null,
  goal text,
  platforms text[] not null default '{}',
  language text not null default 'English',
  start_date date not null,
  days int not null default 7,
  post_count int not null default 7,
  plan jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'waiting', 'ready', 'failed', 'archived')),
  progress int not null default 0,
  stage text,
  error text,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index campaigns_ws_idx on campaigns (workspace_id, created_at desc);

create table designs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id),
  workspace_id uuid not null references workspaces(id),
  name text not null,
  doc jsonb not null,
  template_id text,
  version int not null default 1,
  status text not null default 'active' check (status in ('active', 'archived')),
  thumb_asset_id uuid references media_assets(id),
  created_by uuid references users(id),
  updated_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index designs_ws_idx on designs (workspace_id, updated_at desc);

create table design_versions (
  id bigint generated always as identity primary key,
  org_id uuid not null references orgs(id),
  design_id uuid not null references designs(id),
  version int not null,
  name text not null,
  doc jsonb not null,
  actor_id uuid references users(id),
  created_at timestamptz not null default now(),
  unique (design_id, version)
);

create table design_templates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id),
  workspace_id uuid not null references workspaces(id),
  name text not null,
  doc jsonb not null,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid references users(id),
  created_at timestamptz not null default now()
);

create table posts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id),
  workspace_id uuid not null references workspaces(id),
  campaign_id uuid references campaigns(id),
  title text not null,
  content_type text not null default 'post',
  platform text not null,
  language text not null default 'English',
  status text not null default 'draft' check (status in
    ('idea', 'draft', 'generated', 'pending_approval', 'approved', 'scheduled', 'publishing', 'published', 'failed', 'archived')),
  hook text,
  caption text not null default '',
  cta text,
  hashtags text[] not null default '{}',
  link_url text,
  image_prompt text,
  media_ids uuid[] not null default '{}',
  design_id uuid references designs(id),
  scheduled_at timestamptz,
  flags jsonb not null default '[]'::jsonb,
  sensitive boolean not null default false,
  human_verified_by uuid references users(id),
  human_verified_at timestamptz,
  approved_by uuid references users(id),
  approved_at timestamptz,
  due_notified_at timestamptz,
  published_at timestamptz,
  published_url text,
  published_via text,
  error text,
  ai_meta jsonb not null default '{}'::jsonb,
  series_id uuid,
  version int not null default 1,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index posts_ws_idx on posts (workspace_id, status, scheduled_at);
create index posts_sched_idx on posts (scheduled_at) where status = 'scheduled';
create index posts_campaign_idx on posts (campaign_id);

create table post_versions (
  id bigint generated always as identity primary key,
  org_id uuid not null references orgs(id),
  post_id uuid not null references posts(id),
  version int not null,
  snapshot jsonb not null,
  note text,
  actor_id uuid references users(id),
  created_at timestamptz not null default now(),
  unique (post_id, version)
);

-- Review decisions are also the company's memory: recent reasons are given to the AI as guidance.
create table post_reviews (
  id bigint generated always as identity primary key,
  org_id uuid not null references orgs(id),
  workspace_id uuid not null references workspaces(id),
  post_id uuid not null references posts(id),
  kind text not null check (kind in ('comment', 'submitted', 'approved', 'rejected', 'changes_requested', 'verified')),
  body text,
  user_id uuid references users(id),
  created_at timestamptz not null default now()
);
create index post_reviews_post_idx on post_reviews (post_id, id);
create index post_reviews_ws_idx on post_reviews (workspace_id, id desc);

create table notifications (
  id bigint generated always as identity primary key,
  org_id uuid not null references orgs(id),
  workspace_id uuid references workspaces(id),
  kind text not null,
  title text not null,
  body text,
  link text,
  read_by uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index notifications_org_idx on notifications (org_id, id desc);

-- ---------- RLS and grants ----------
do $$
declare t text;
begin
  foreach t in array array['ai_task_routes','campaigns','designs','design_versions','design_templates','posts',
                           'post_versions','post_reviews','notifications']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (org_id = app_org()) with check (org_id = app_org())', t);
  end loop;
end $$;
grant select, insert, update on ai_task_routes, campaigns, designs, design_templates, posts, notifications to aisos_app;
grant select, insert on design_versions, post_versions, post_reviews to aisos_app;
grant usage on all sequences in schema public to aisos_app;

-- Posts whose time has come, for the worker (ids only).
create function due_posts()
returns table (org_id uuid, post_id uuid)
language sql stable security definer set search_path = public as $$
  select p.org_id, p.id from posts p
  where p.status = 'scheduled' and p.scheduled_at <= now() and p.due_notified_at is null
  order by p.scheduled_at limit 200
$$;
-- Jobs cut off by a restart, for recovery.
create function stuck_campaigns(p_age interval)
returns table (org_id uuid, campaign_id uuid)
language sql stable security definer set search_path = public as $$
  select c.org_id, c.id from campaigns c where c.status in ('queued', 'running') and c.updated_at < now() - p_age limit 50
$$;
revoke execute on function user_orgs(uuid), due_posts(), stuck_campaigns(interval) from public;
grant execute on function user_orgs(uuid), due_posts(), stuck_campaigns(interval) to aisos_app;
