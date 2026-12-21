-- Automation Builder: when something happens in Orbit, do something in Orbit.
-- Rules never publish, approve or schedule. They write drafts, send drafts for approval and notify people.
create table automations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id),
  workspace_id uuid not null references workspaces(id),
  name text not null,
  trigger jsonb not null,
  action jsonb not null,
  enabled boolean not null default true,
  status text not null default 'active' check (status in ('active', 'archived')),
  next_run_at timestamptz,
  cursor_at timestamptz not null default now(),
  last_run_at timestamptz,
  last_result text,
  last_error text,
  run_count int not null default 0,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index automations_ws_idx on automations (workspace_id, created_at desc);
create index automations_due_idx on automations (next_run_at) where enabled and status = 'active';
alter table automations enable row level security;
create policy tenant_isolation on automations using (org_id = app_org()) with check (org_id = app_org());
grant select, insert, update on automations to aisos_app;

-- Rules due for a check, for the worker.
create function due_automations()
returns table (org_id uuid, automation_id uuid)
language sql stable security definer set search_path = public as $$
  select a.org_id, a.id from automations a
  where a.enabled and a.status = 'active' and (a.next_run_at is null or a.next_run_at <= now())
  order by a.next_run_at nulls first limit 100
$$;
revoke execute on function due_automations() from public;
grant execute on function due_automations() to aisos_app;
