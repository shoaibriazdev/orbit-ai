import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PLATFORM_IDS } from '@aisos/core';
import { FeedError, fetchFeedText, parseFeed, refreshFeed, trendsUrl, writeAudit } from '@aisos/db';
import { insertPost, loadCompany, regenerateSection } from '@aisos/engine';
import { badRequest, forbidden, notFound } from '../lib/errors';
import { assertCompany, orgAccess, parseUuid, tenant } from '../lib/tenancy';
import { aiError } from './ai';
import { mapPost } from './content';

const mapSource = (s: any) => ({
  id: s.id, workspaceId: s.workspace_id, kind: s.kind, name: s.name, url: s.url, enabled: s.enabled, lastFetchedAt: s.last_fetched_at, lastError: s.last_error, items: s.items ?? undefined,
});
const mapItem = (i: any) => ({
  id: i.id, workspaceId: i.workspace_id, sourceId: i.source_id, sourceName: i.source_name, kind: i.kind, title: i.title, link: i.link, summary: i.summary, publisher: i.publisher,
  traffic: i.traffic, related: i.related, publishedAt: i.published_at, fetchedAt: i.fetched_at, status: i.status, postId: i.post_id,
});

/** Suggested free feeds people can add with one click. Each is a public RSS feed meant for reuse in readers. */
export const FEED_SUGGESTIONS = [
  { kind: 'trends', name: 'Google Trends, Pakistan', geo: 'PK' },
  { kind: 'trends', name: 'Google Trends, United States', geo: 'US' },
  { kind: 'news', name: 'Google News search', template: 'https://news.google.com/rss/search?q={q}&hl=en-US&gl=US&ceid=US:en' },
] as const;

export async function feedRoutes(app: FastifyInstance) {
  const base = '/orgs/:orgId/workspaces/:wsId';

  app.get(`${base}/feeds`, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    const wsId = assertCompany(ctx, (req.params as any).wsId);
    return tenant(ctx, async (db) => ({
      feeds: (await db.query(`select s.*, (select count(*)::int from feed_items i where i.source_id = s.id) items from feed_sources s where workspace_id = $1 order by enabled desc, created_at`, [wsId])).rows.map(mapSource),
      suggestions: FEED_SUGGESTIONS,
    }));
  });

  app.post(`${base}/feeds`, { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    const wsId = assertCompany(ctx, (req.params as any).wsId);
    const b = z.union([
      z.object({ kind: z.literal('trends'), geo: z.string().trim().toUpperCase().length(2), name: z.string().trim().min(1).max(120).optional() }),
      z.object({ kind: z.literal('news'), url: z.string().trim().url().max(2000), name: z.string().trim().min(1).max(120).optional() }),
    ]).parse(req.body);
    let url: string;
    let title = '';
    try {
      url = b.kind === 'trends' ? trendsUrl(b.geo) : b.url;
      const feed = parseFeed(await fetchFeedText(url)); // check it before saving
      title = feed.title;
    } catch (e) {
      if (e instanceof FeedError) throw badRequest(e.message);
      throw e;
    }
    const name = b.name ?? (b.kind === 'trends' ? `Google Trends, ${b.geo}` : title || new URL(url).hostname);
    return tenant(ctx, async (db) => {
      await db.query('select 1 from workspaces where id = $1', [wsId]);
      const r = await db.query(
        `insert into feed_sources (org_id, workspace_id, kind, name, url, created_by) values ($1,$2,$3,$4,$5,$6)
         on conflict (workspace_id, url) do update set enabled = true, name = excluded.name returning *`,
        [ctx.orgId, wsId, b.kind, name, url, ctx.user.id],
      );
      const fetched = await refreshFeed(db, r.rows[0].id);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'feed.added', targetType: 'feed', targetId: r.rows[0].id, data: { kind: b.kind, url }, ip: req.ip });
      return { feed: mapSource((await db.query('select * from feed_sources where id = $1', [r.rows[0].id])).rows[0]), added: fetched.added };
    });
  });

  app.patch('/orgs/:orgId/feeds/:id', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    const b = z.object({ enabled: z.boolean().optional(), name: z.string().trim().min(1).max(120).optional() }).parse(req.body);
    return tenant(ctx, async (db) => {
      const s = (await db.query('select * from feed_sources where id = $1', [parseUuid((req.params as any).id)])).rows[0];
      if (!s) throw notFound('Feed');
      assertCompany(ctx, s.workspace_id);
      const r = await db.query('update feed_sources set enabled = coalesce($2, enabled), name = coalesce($3, name) where id = $1 returning *', [s.id, b.enabled ?? null, b.name ?? null]);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'feed.changed', targetType: 'feed', targetId: s.id, data: b, ip: req.ip });
      return { feed: mapSource(r.rows[0]) };
    });
  });

  app.post('/orgs/:orgId/feeds/:id/refresh', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    return tenant(ctx, async (db) => {
      const s = (await db.query('select * from feed_sources where id = $1', [parseUuid((req.params as any).id)])).rows[0];
      if (!s) throw notFound('Feed');
      assertCompany(ctx, s.workspace_id);
      const r = await refreshFeed(db, s.id);
      return { ...r, feed: mapSource((await db.query('select * from feed_sources where id = $1', [s.id])).rows[0]) };
    });
  });

  app.get(`${base}/stories`, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    const wsId = assertCompany(ctx, (req.params as any).wsId);
    const q = z.object({ kind: z.enum(['news', 'trends']).optional(), status: z.enum(['new', 'used', 'dismissed', 'open']).default('open'), q: z.string().trim().max(100).optional(), limit: z.coerce.number().int().min(1).max(200).default(60) }).parse(req.query);
    return tenant(ctx, async (db) => ({
      stories: (await db.query(
        `select i.*, s.name source_name, s.kind from feed_items i join feed_sources s on s.id = i.source_id
         where i.workspace_id = $1 and s.enabled and ($2::text is null or s.kind = $2)
           and (case when $3 = 'open' then i.status <> 'dismissed' else i.status = $3 end)
           and ($4::text is null or i.title ilike '%' || $4 || '%' or i.summary ilike '%' || $4 || '%')
         order by coalesce(i.published_at, i.fetched_at) desc limit $5`,
        [wsId, q.kind ?? null, q.status, q.q?.replace(/[%_\\]/g, (m) => '\\' + m) ?? null, q.limit],
      )).rows.map(mapItem),
    }));
  });

  app.post('/orgs/:orgId/stories/:id/dismiss', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    const { undo } = z.object({ undo: z.boolean().default(false) }).parse(req.body ?? {});
    return tenant(ctx, async (db) => {
      const i = (await db.query('select * from feed_items where id = $1', [parseUuid((req.params as any).id)])).rows[0];
      if (!i) throw notFound('Story');
      assertCompany(ctx, i.workspace_id);
      const r = await db.query(`update feed_items set status = case when $2 then (case when post_id is null then 'new' else 'used' end) else 'dismissed' end where id = $1 returning *`, [i.id, undo]);
      return { story: mapItem(r.rows[0]) };
    });
  });

  // A story becomes a draft post. With AI, the caption is written from the story's own words only; a person checks the source before publishing.
  app.post('/orgs/:orgId/stories/:id/draft', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    const b = z.object({ platform: z.enum(PLATFORM_IDS as [string, ...string[]]), withAi: z.boolean().default(true), angle: z.string().trim().max(300).optional(), language: z.string().trim().max(40).optional() }).parse(req.body);
    if (b.withAi && !ctx.can('ai.use')) throw forbidden();
    const { item, c } = await tenant(ctx, async (db) => {
      const item = (await db.query('select i.*, s.kind, s.name source_name from feed_items i join feed_sources s on s.id = i.source_id where i.id = $1', [parseUuid((req.params as any).id)])).rows[0];
      if (!item) throw notFound('Story');
      assertCompany(ctx, item.workspace_id);
      return { item, c: (await loadCompany(db, item.workspace_id))! };
    });
    const source = item.link ?? item.related?.[0]?.url ?? null;
    const isNews = item.kind === 'news' || c.ws.content_policy === 'news';
    const facts = [item.title, item.summary, ...(item.related ?? []).map((r: any) => `${r.title} (${r.source ?? 'source'})`)].filter(Boolean).join(' | ').slice(0, 1500);
    const draft = { title: item.title.slice(0, 200), platform: b.platform, caption: '', hook: null, cta: null, hashtags: [] as string[], language: b.language ?? 'English' };
    let caption = '';
    let meta: { provider: string; model: string } | null = null;
    if (b.withAi) {
      const instruction = [
        item.kind === 'trends' ? `People are searching for "${item.title}" right now. Write a post that connects this to the company only if it fits naturally.` : 'Write a post about this news story.',
        'Use only the facts given here. Do not add numbers, names, quotes or events that are not in them. Say where the story comes from.',
        b.angle ? `Angle: ${b.angle}` : '',
      ].filter(Boolean).join(' ');
      const r = await regenerateSection({ orgId: ctx.orgId, workspaceId: c.ws.id, actorId: ctx.user.id, purpose: 'story-draft' }, c, { ...draft, caption: `Story: ${facts}` }, 'caption', instruction.slice(0, 500)).catch(aiError);
      caption = r.value;
      meta = r.meta;
    }
    return tenant(ctx, async (db) => {
      const row = await insertPost(db, c, ctx.orgId, ctx.user.id, {
        ...draft, status: b.withAi ? 'draft' : 'idea', contentType: isNews ? 'news' : 'post', caption, linkUrl: source,
        aiMeta: meta ? { ...meta, source: 'story', storyId: item.id } : { source: 'story', storyId: item.id },
      });
      await db.query(
        `insert into post_reviews (org_id, workspace_id, post_id, kind, body, user_id) values ($1,$2,$3,'comment',$4,$5)`,
        [ctx.orgId, c.ws.id, row.id, `From ${item.source_name}: ${item.title}${source ? `\n${source}` : ''}\nCheck the source before this is published.`, ctx.user.id],
      );
      await db.query("update feed_items set status = 'used', post_id = $2 where id = $1", [item.id, row.id]);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'story.drafted', targetType: 'post', targetId: row.id, data: { storyId: item.id, withAi: b.withAi }, ip: req.ip });
      return { post: mapPost(row) };
    });
  });
}
