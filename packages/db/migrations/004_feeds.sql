-- Trends and news: public RSS or Atom feeds and Google Trends' public RSS, per company.
-- Nothing is scraped. Stories only become drafts; a person checks the source before anything is published.
create table feed_sources (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id),
  workspace_id uuid not null references workspaces(id),
  kind text not null check (kind in ('news', 'trends')),
  name text not null check (length(name) between 1 and 120),
  url text not null,
  enabled boolean not null default true,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  last_fetched_at timestamptz,
  last_error text,
  fail_count int not null default 0,
  unique (workspace_id, url)
);
create table feed_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id),
  workspace_id uuid not null references workspaces(id),
  source_id uuid not null references feed_sources(id),
  guid text not null,
  title text not null,
  link text,
  summary text,
  publisher text,
  traffic text,
  related jsonb not null default '[]',
  published_at timestamptz,
  fetched_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new', 'used', 'dismissed')),
  post_id uuid references posts(id),
  unique (source_id, guid)
);
create index feed_items_ws_idx on feed_items (workspace_id, published_at desc nulls last);
create index feed_sources_due_idx on feed_sources (last_fetched_at) where enabled;

alter table feed_sources enable row level security;
alter table feed_items enable row level security;
create policy tenant_isolation on feed_sources using (org_id = app_org()) with check (org_id = app_org());
create policy tenant_isolation on feed_items using (org_id = app_org()) with check (org_id = app_org());
grant select, insert, update on feed_sources, feed_items to aisos_app;

-- Feeds due for a check, for the worker. Ones that keep failing are checked less often.
create function due_feeds()
returns table (org_id uuid, source_id uuid)
language sql stable security definer set search_path = public as $$
  select s.org_id, s.id from feed_sources s
  where s.enabled and (s.last_fetched_at is null or s.last_fetched_at < now() - interval '30 minutes' * least(1 + s.fail_count, 24))
  order by s.last_fetched_at nulls first limit 100
$$;
revoke execute on function due_feeds() from public;
grant execute on function due_feeds() to aisos_app;
