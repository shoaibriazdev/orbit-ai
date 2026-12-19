import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withGlobal } from '@aisos/db';
import { companyFilter, orgAccess, tenant } from '../lib/tenancy';
import { mapPost } from './content';

export async function insightRoutes(app: FastifyInstance) {
  // Dashboard: everything is counted from this database. Values nobody measured are null, never zero or invented.
  app.get('/orgs/:orgId/dashboard', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    const q = z.object({ workspaceId: z.string().uuid().optional(), from: z.string().datetime({ offset: true }), to: z.string().datetime({ offset: true }) }).parse(req.query);
    const only = companyFilter(ctx, q.workspaceId);
    const p = [only, q.from, q.to];
    const data = await tenant(ctx, async (db) => {
      const rows = async (sql: string, v: unknown[] = p) => (await db.query(sql, v)).rows;
      const MINE = '($1::uuid[] is null or workspace_id = any($1))';
      const RANGE = 'created_at >= $2 and created_at < $3';
      const status = await rows(`select status, count(*)::int n from posts where ${MINE} group by 1`, [only]);
      const [t] = await rows(`select
          (select count(*)::int from posts where ${MINE} and ${RANGE}) created,
          (select count(*)::int from posts where ${MINE} and ai_meta ? 'model' and ${RANGE}) ai_posts,
          (select count(*)::int from posts where ${MINE} and published_at >= $2 and published_at < $3) published,
          (select count(*)::int from media_assets where ${MINE} and origin = 'ai' and ${RANGE}) ai_images,
          (select count(*)::int from designs where ${MINE} and ${RANGE}) designs,
          (select count(*)::int from campaigns where ${MINE} and status <> 'archived' and ${RANGE}) campaigns,
          (select count(*)::int from social_accounts where ${MINE} and status = 'connected') accounts,
          (select count(*)::int from social_accounts where ${MINE} and status = 'needs_reconnect') reconnect,
          (select count(*)::int from campaigns where ${MINE} and status = 'failed') failed_campaigns,
          (select count(*)::int from job_runs where ${MINE} and status = 'failed' and ${RANGE}) failed_jobs,
          (select count(*)::int from posts where ${MINE} and status = 'scheduled' and due_notified_at is not null) due_now`);
      const [ai] = await rows(`select count(*) filter (where ok)::int calls, count(*) filter (where not ok)::int failures, coalesce(sum(input_tokens + output_tokens), 0)::float tokens, coalesce(sum(images), 0)::int images, coalesce(sum(cost_usd), 0)::float cost from ai_usage where ${MINE} and ${RANGE}`);
      const daily = await rows(`select to_char(d, 'YYYY-MM-DD') as day,
          (select count(*)::int from posts where ${MINE} and created_at >= d and created_at < d + interval '1 day') created,
          (select count(*)::int from posts where ${MINE} and published_at >= d and published_at < d + interval '1 day') published,
          (select coalesce(sum(input_tokens + output_tokens), 0)::float from ai_usage where ${MINE} and created_at >= d and created_at < d + interval '1 day') tokens
        from generate_series($2::timestamptz, $3::timestamptz - interval '1 second', interval '1 day') d limit 400`);
      const platforms = await rows(`select platform, count(*)::int n from posts where ${MINE} and status <> 'archived' and ${RANGE} group by 1 order by 2 desc`);
      const companies = await rows(`select w.id, w.name,
          count(p.id) filter (where p.status = 'scheduled')::int scheduled, count(p.id) filter (where p.status = 'pending_approval')::int pending,
          count(p.id) filter (where p.published_at >= $2 and p.published_at < $3)::int published, count(p.id) filter (where p.status in ('draft', 'generated', 'idea'))::int drafts
        from workspaces w left join posts p on p.workspace_id = w.id where w.status = 'active' and ($1::uuid[] is null or w.id = any($1)) group by w.id order by w.created_at`);
      const upcoming = await rows(`select p.*, (select d.thumb_asset_id from designs d where d.id = p.design_id) thumb_id from posts p where ($1::uuid[] is null or p.workspace_id = any($1)) and p.scheduled_at >= now() and p.status in ('scheduled', 'approved', 'pending_approval', 'generated', 'draft') order by p.scheduled_at limit 8`, [only]);
      const activity = ctx.can('audit.read')
        ? await rows(`select a.id, a.action, a.target_type, a.target_id, a.data, a.created_at, u.name actor from audit_log a left join users u on a.actor_type = 'user' and u.id::text = a.actor_id where $1::uuid is null or a.target_id = $1::text or a.target_id in (select id::text from posts where workspace_id = $1) order by a.id desc limit 10`, [q.workspaceId ?? null])
        : [];
      return { status: Object.fromEntries(status.map((s) => [s.status, s.n])), totals: t, ai, daily, platforms, companies, upcoming: upcoming.map(mapPost), activity };
    });
    const stopped = await withGlobal(async (db) => (await db.query("select value from platform_settings where key = 'autopilot'")).rows[0]?.value?.stopped === true);
    return {
      ...data,
      // No connected platform reports these yet, so there is nothing truthful to show.
      audience: { followers: null, reach: null, impressions: null, engagement: null, reason: data.totals.accounts ? 'Connected accounts do not send statistics to Orbit yet.' : 'Connect a social account to see followers, reach and engagement.' },
      autopilot: { orgStopped: ctx.autopilotStopped, globalStopped: stopped }, freeMode: ctx.freeMode, publishingEnabled: ctx.publishingEnabled,
    };
  });

  app.get('/orgs/:orgId/search', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    const { q } = z.object({ q: z.string().trim().min(2).max(80) }).parse(req.query);
    return tenant(ctx, async (db) => {
      const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
      const v = [ctx.workspaceIds, like];
      const IN = '($1::uuid[] is null or workspace_id = any($1))';
      const r = await db.query(
        `(select 'post' kind, id, workspace_id, title, status sub from posts where ${IN} and status <> 'archived' and (title ilike $2 or caption ilike $2) order by updated_at desc limit 8)
         union all (select 'campaign', id, workspace_id, name, status from campaigns where ${IN} and status <> 'archived' and (name ilike $2 or brief ilike $2) order by created_at desc limit 4)
         union all (select 'design', id, workspace_id, name, 'carousel' from designs where ${IN} and status = 'active' and name ilike $2 order by updated_at desc limit 5)
         union all (select 'media', id, workspace_id, filename, kind from media_assets where ${IN} and status = 'active' and not ('_thumb' = any(tags)) and filename ilike $2 order by created_at desc limit 5)
         union all (select 'knowledge', id, workspace_id, title, kind from kb_items where ${IN} and status = 'active' and (title ilike $2 or content ilike $2) limit 5)
         union all (select 'company', id, id, name, coalesce(industry, '') from workspaces where status = 'active' and ($1::uuid[] is null or id = any($1)) and name ilike $2 limit 5)`, v);
      return { results: r.rows.map((x) => ({ kind: x.kind, id: x.id, workspaceId: x.workspace_id, title: x.title, sub: x.sub })) };
    });
  });

  app.get('/orgs/:orgId/notifications', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    return tenant(ctx, async (db) => {
      const v = [ctx.workspaceIds, ctx.user.id];
      const IN = '($1::uuid[] is null or workspace_id = any($1))';
      const rows = (await db.query(`select id, workspace_id, kind, title, body, link, created_at, $2::uuid = any(read_by) as read from notifications where ${IN} order by id desc limit 40`, v)).rows;
      const unread = (await db.query(`select count(*)::int n from notifications where ${IN} and not ($2::uuid = any(read_by))`, v)).rows[0].n;
      return { unread, notifications: rows.map((n) => ({ id: Number(n.id), workspaceId: n.workspace_id, kind: n.kind, title: n.title, body: n.body, link: n.link, createdAt: n.created_at, read: n.read })) };
    });
  });
  app.post('/orgs/:orgId/notifications/read', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    const { ids } = z.object({ ids: z.array(z.number().int()).max(100).optional() }).parse(req.body ?? {});
    await tenant(ctx, (db) => db.query('update notifications set read_by = array_append(read_by, $2::uuid) where ($1::uuid[] is null or workspace_id = any($1)) and not ($2::uuid = any(read_by)) and ($3::bigint[] is null or id = any($3))', [ctx.workspaceIds, ctx.user.id, ids ?? null]));
    return { ok: true };
  });
}
