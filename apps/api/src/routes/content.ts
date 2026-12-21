import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { addDays, calendarIssues, cleanHashtag, CONTENT_TYPES, dateInZone, isTimeZone, PLATFORM_IDS, POST_STATUSES, STATUS_LABEL, timeInZone, transitionPermission, zonedToUtc, type ContentFlag, type PostStatus } from '@aisos/core';
import { writeAudit, type Db } from '@aisos/db';
import { checkPost, insertPost, loadCompany, notify, regenerateSection, SECTIONS, SNAPSHOT_FIELDS, snapshotPost, type Section } from '@aisos/engine';
import { badRequest, forbidden, HttpError, notFound } from '../lib/errors';
import { QUEUES, queue } from '../lib/queues';
import { stableMediaPath } from '../lib/storage';
import { companyFilter, orgAccess, parseUuid, tenant, type OrgContext } from '../lib/tenancy';
import { aiError } from './ai';

export function mapPost(p: any) {
  const thumb = p.thumb_id ?? p.media_ids?.[0] ?? null;
  return {
    id: p.id, workspaceId: p.workspace_id, campaignId: p.campaign_id, title: p.title, contentType: p.content_type, platform: p.platform, language: p.language, status: p.status as PostStatus,
    hook: p.hook, caption: p.caption, cta: p.cta, hashtags: p.hashtags, linkUrl: p.link_url, imagePrompt: p.image_prompt, mediaIds: p.media_ids, designId: p.design_id,
    media: (p.media_ids ?? []).map((id: string) => ({ id, thumbUrl: stableMediaPath(p.org_id, id, 640) })),
    thumbUrl: thumb ? stableMediaPath(p.org_id, thumb, 320) : null,
    scheduledAt: p.scheduled_at, flags: p.flags as ContentFlag[], sensitive: p.sensitive, humanVerifiedAt: p.human_verified_at, approvedAt: p.approved_at, dueNotifiedAt: p.due_notified_at,
    publishedAt: p.published_at, publishedUrl: p.published_url, publishedVia: p.published_via, error: p.error, aiMeta: p.ai_meta, seriesId: p.series_id, version: p.version, createdAt: p.created_at, updatedAt: p.updated_at,
  };
}
const THUMB = '(select d.thumb_asset_id from designs d where d.id = p.design_id) thumb_id';

const url = z.string().trim().url().max(1000).refine((u) => /^https?:\/\//i.test(u), 'Use a web address');
const fields = z.object({
  title: z.string().trim().min(1).max(200),
  contentType: z.enum(CONTENT_TYPES),
  platform: z.string().refine((p) => PLATFORM_IDS.includes(p), 'Unknown platform'),
  language: z.string().trim().max(40),
  hook: z.string().max(500).nullable(),
  caption: z.string().max(63000),
  cta: z.string().max(500).nullable(),
  hashtags: z.array(z.string().max(80)).max(30).transform((a) => [...new Set(a.map(cleanHashtag).filter(Boolean))]),
  linkUrl: url.nullable().or(z.literal('').transform(() => null)),
  imagePrompt: z.string().max(2000).nullable(),
  mediaIds: z.array(z.string().uuid()).max(20),
  designId: z.string().uuid().nullable(),
});
const COL: Record<string, string> = {
  title: 'title', contentType: 'content_type', platform: 'platform', language: 'language', hook: 'hook', caption: 'caption', cta: 'cta', hashtags: 'hashtags', linkUrl: 'link_url',
  imagePrompt: 'image_prompt', mediaIds: 'media_ids', designId: 'design_id',
};

async function getPost(db: Db, ctx: OrgContext, idRaw: unknown, lock = false) {
  const id = parseUuid(idRaw, 'Post');
  const row = (await db.query(`select p.*, ${THUMB} from posts p where p.id = $1 ${lock ? 'for update of p' : ''}`, [id])).rows[0];
  if (!row || (ctx.workspaceIds && !ctx.workspaceIds.includes(row.workspace_id))) throw notFound('Post');
  return row;
}

/** Files and designs must belong to the same company as the post. */
async function checkRefs(db: Db, wsId: string, mediaIds?: string[], designId?: string | null) {
  if (mediaIds?.length && (await db.query('select count(*)::int n from media_assets where workspace_id = $1 and id = any($2)', [wsId, mediaIds])).rows[0].n !== new Set(mediaIds).size) throw notFound('Media');
  if (designId && !(await db.query('select 1 from designs where id = $1 and workspace_id = $2', [designId, wsId])).rowCount) throw notFound('Design');
}

/** Saves new content as a new version. Approved content that changes must be approved again. */
async function saveContent(db: Db, ctx: OrgContext, row: any, changes: Record<string, unknown>, note: string) {
  if (['publishing', 'published', 'archived'].includes(row.status)) throw badRequest(`A ${STATUS_LABEL[row.status as PostStatus].toLowerCase()} post cannot be edited. Duplicate it instead.`);
  const next = { ...row, ...changes };
  const company = (await loadCompany(db, row.workspace_id))!;
  const chk = checkPost(company, { caption: next.caption, hook: next.hook, cta: next.cta, hashtags: next.hashtags, platform: next.platform });
  const back = ['approved', 'scheduled', 'pending_approval', 'failed'].includes(row.status);
  const cols = Object.keys(changes);
  const vals = [row.id, JSON.stringify(chk.flags), chk.sensitive, back ? 'draft' : row.status, ...Object.values(changes)];
  const saved = (
    await db.query(
      `update posts set ${cols.map((c, i) => `${c} = $${i + 5}`).join(', ')}${cols.length ? ',' : ''} flags = $2, sensitive = $3, status = $4, version = version + 1, updated_at = now(),
         approved_by = null, approved_at = null, human_verified_by = null, human_verified_at = null, due_notified_at = null where id = $1 returning *`,
      vals,
    )
  ).rows[0];
  await snapshotPost(db, saved, ctx.user.id, note);
  return { post: { ...saved, thumb_id: row.thumb_id }, sentBack: back && row.status !== 'failed' };
}

/** Approval, scheduling, verification and marking as published stay with a person, never with Claude's token. */
function humanOnly(ctx: OrgContext, to: string) {
  if (ctx.user.tokenId && ['approved', 'scheduled', 'published', 'verified'].includes(to)) {
    throw new HttpError(403, 'HUMAN_ONLY', 'Only a person can approve, schedule, verify or mark a post as published. Open it in Orbit.');
  }
}

const transitionBody = z.object({
  to: z.enum(POST_STATUSES),
  note: z.string().trim().max(2000).optional(),
  rejected: z.boolean().default(false),
  acknowledgeFlags: z.boolean().default(false),
  scheduledAt: z.string().datetime({ offset: true }).optional(),
  publishedUrl: url.optional().or(z.literal('').transform(() => undefined)),
});

async function transition(db: Db, ctx: OrgContext, row: any, b: z.infer<typeof transitionBody>, ip: string) {
  const from = row.status as PostStatus;
  const need = transitionPermission(from, b.to);
  if (!need) throw badRequest(`A post cannot go from ${STATUS_LABEL[from]} to ${STATUS_LABEL[b.to]}`, 'BAD_TRANSITION');
  const decision = from === 'pending_approval' && b.to === 'draft';
  if (!ctx.can(need) && !(decision && ctx.can('content.approve'))) throw forbidden();
  const flags = row.flags as ContentFlag[];
  let review: string | null = null;

  if (b.to === 'pending_approval') {
    if (!row.caption.trim()) throw badRequest('Write the caption before sending it for approval');
    review = 'submitted';
  }
  if (b.to === 'approved' && from === 'pending_approval') {
    const block = flags.filter((f) => f.severity === 'block');
    if (block.length) throw new HttpError(409, 'BLOCKED', `Fix this first: ${block.map((f) => `${f.message} (${f.text})`).join('; ')}`);
    if (row.sensitive && !row.human_verified_at) throw new HttpError(409, 'NEEDS_VERIFICATION', 'A person must check the facts and sources before this can be approved');
    if (flags.some((f) => f.severity === 'warn') && !b.acknowledgeFlags) throw new HttpError(409, 'FLAGS', 'Confirm that the marked claims are true before approving');
    review = 'approved';
  }
  if (decision && ctx.can('content.approve') && b.note) review = b.rejected ? 'rejected' : 'changes_requested';
  let at = row.scheduled_at as Date | null;
  if (b.to === 'scheduled') {
    at = b.scheduledAt ? new Date(b.scheduledAt) : at;
    if (!at || +at < Date.now() - 60_000) throw badRequest('Choose a time in the future');
  }
  const r = (
    await db.query(
      `update posts set status = $2, scheduled_at = $3, updated_at = now(), due_notified_at = case when $2 = 'scheduled' then null else due_notified_at end,
         approved_by = case when $4 then $5::uuid when $2 in ('draft', 'idea') then null else approved_by end,
         approved_at = case when $4 then now() when $2 in ('draft', 'idea') then null else approved_at end,
         published_at = case when $2 = 'published' then now() else published_at end,
         published_url = case when $2 = 'published' then $6 else published_url end,
         published_via = case when $2 = 'published' then 'manual' else published_via end, error = null
       where id = $1 returning *`,
      [row.id, b.to, at, review === 'approved', ctx.user.id, b.publishedUrl ?? null],
    )
  ).rows[0];
  if (review || b.note) await db.query('insert into post_reviews (org_id, workspace_id, post_id, kind, body, user_id) values ($1,$2,$3,$4,$5,$6)', [ctx.orgId, row.workspace_id, row.id, review ?? 'comment', b.note ?? null, ctx.user.id]);
  if (review === 'submitted') await notify(db, ctx.orgId, { workspaceId: row.workspace_id, kind: 'approval', title: `Approval needed: ${row.title}`, body: `${ctx.user.name} sent this post for approval.`, link: '/approvals' });
  if (review && review !== 'submitted') await notify(db, ctx.orgId, { workspaceId: row.workspace_id, kind: 'review', title: `${review === 'approved' ? 'Approved' : review === 'rejected' ? 'Rejected' : 'Changes requested'}: ${row.title}`, body: b.note, link: `/content?post=${row.id}` });
  await writeAudit(db, {
    orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: `post.${b.to}`, targetType: 'post', targetId: row.id, ip,
    data: { from, title: row.title, ...(review === 'approved' ? { version: row.version, acknowledgedFlags: flags.filter((f) => f.severity === 'warn').map((f) => f.text) } : {}) },
  });
  return { ...r, thumb_id: row.thumb_id };
}

const mapCampaign = (c: any) => ({
  id: c.id, workspaceId: c.workspace_id, name: c.name, brief: c.brief, goal: c.goal, platforms: c.platforms, language: c.language, startDate: c.start_day, days: c.days, postCount: c.post_count,
  plan: c.plan, status: c.status, progress: c.progress, stage: c.stage, error: c.error, createdAt: c.created_at, updatedAt: c.updated_at, postsWritten: c.posts_written ?? 0,
});
const CAMPAIGN = "select c.*, to_char(c.start_date, 'YYYY-MM-DD') start_day, (select count(*)::int from posts p where p.campaign_id = c.id) posts_written from campaigns c";

export async function contentRoutes(app: FastifyInstance) {
  const enqueue = async (orgId: string, campaignId: string, key: string) => {
    try {
      await queue(QUEUES.generation).add('campaign', { orgId, campaignId }, { jobId: `campaign-${campaignId}-${key}`, attempts: 2 });
    } catch {
      throw new HttpError(503, 'QUEUE_DOWN', 'The background worker queue is not reachable. Start Valkey and try again.');
    }
  };

  // ---------- Campaigns ----------
  app.post('/orgs/:orgId/workspaces/:wsId/campaigns', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    if (!ctx.can('ai.use')) throw forbidden();
    const b = z.object({
      brief: z.string().trim().min(5).max(4000), name: z.string().trim().max(120).optional(), goal: z.string().trim().max(300).optional(),
      platforms: z.array(z.string().refine((p) => PLATFORM_IDS.includes(p), 'Unknown platform')).min(1).max(10), language: z.string().trim().max(40).default('English'),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), days: z.number().int().min(1).max(60).default(7), postCount: z.number().int().min(1).max(30).default(7),
    }).parse(req.body);
    const row = await tenant(ctx, async (db) => {
      const r = await db.query(
        `insert into campaigns (org_id, workspace_id, name, brief, goal, platforms, language, start_date, days, post_count, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
        [ctx.orgId, (req.params as any).wsId, b.name || 'New campaign', b.brief, b.goal ?? null, b.platforms, b.language, b.startDate, b.days, b.postCount, ctx.user.id],
      );
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'campaign.created', targetType: 'campaign', targetId: r.rows[0].id, data: { posts: b.postCount, platforms: b.platforms }, ip: req.ip });
      return (await db.query(`${CAMPAIGN} where c.id = $1`, [r.rows[0].id])).rows[0];
    });
    await enqueue(ctx.orgId, row.id, '0');
    return { campaign: mapCampaign(row) };
  });

  app.get('/orgs/:orgId/campaigns', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    const { workspaceId } = z.object({ workspaceId: z.string().uuid().optional() }).parse(req.query);
    const rows = await tenant(ctx, async (db) => (await db.query(`${CAMPAIGN} where c.status <> 'archived' and ($1::uuid[] is null or c.workspace_id = any($1)) order by c.created_at desc limit 100`, [companyFilter(ctx, workspaceId)])).rows);
    return { campaigns: rows.map(mapCampaign) };
  });

  const getCampaign = async (db: Db, ctx: OrgContext, idRaw: unknown) => {
    const row = (await db.query(`${CAMPAIGN} where c.id = $1`, [parseUuid(idRaw, 'Campaign')])).rows[0];
    if (!row || (ctx.workspaceIds && !ctx.workspaceIds.includes(row.workspace_id))) throw notFound('Campaign');
    return row;
  };
  app.get('/orgs/:orgId/campaigns/:id', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    return { campaign: mapCampaign(await tenant(ctx, (db) => getCampaign(db, ctx, (req.params as any).id))) };
  });
  app.post('/orgs/:orgId/campaigns/:id/:action(resume|archive)', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    const { id, action } = req.params as any;
    const row = await tenant(ctx, async (db) => {
      const c = await getCampaign(db, ctx, id);
      if (action === 'resume' && !['failed', 'waiting'].includes(c.status)) throw badRequest('This campaign is not stopped');
      await db.query('update campaigns set status = $2, error = null, updated_at = now() where id = $1', [c.id, action === 'resume' ? 'queued' : 'archived']);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: `campaign.${action}d`, targetType: 'campaign', targetId: c.id, ip: req.ip });
      return getCampaign(db, ctx, id);
    });
    if (action === 'resume') await enqueue(ctx.orgId, row.id, String(Date.now()));
    return { campaign: mapCampaign(row) };
  });

  // ---------- Posts ----------
  app.get('/orgs/:orgId/posts', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    const q = z.object({
      workspaceId: z.string().uuid().optional(), status: z.string().max(200).optional(), platform: z.string().max(40).optional(), campaignId: z.string().uuid().optional(),
      from: z.string().datetime({ offset: true }).optional(), to: z.string().datetime({ offset: true }).optional(), q: z.string().max(100).optional(),
      order: z.enum(['scheduled', 'updated']).default('updated'), limit: z.coerce.number().int().min(1).max(500).default(200),
    }).parse(req.query);
    const rows = await tenant(ctx, async (db) => (
      await db.query(
        `select p.*, ${THUMB} from posts p
          where ($1::uuid[] is null or p.workspace_id = any($1)) and (case when $2::text[] is null then p.status <> 'archived' else p.status = any($2) end)
            and ($3::text is null or p.platform = $3) and ($4::uuid is null or p.campaign_id = $4)
            and ($5::timestamptz is null or p.scheduled_at >= $5) and ($6::timestamptz is null or p.scheduled_at < $6)
            and ($7::text is null or p.title ilike '%' || $7 || '%' or p.caption ilike '%' || $7 || '%')
          order by ${q.order === 'scheduled' ? 'p.scheduled_at nulls last, p.id' : 'p.updated_at desc'} limit $8`,
        [companyFilter(ctx, q.workspaceId), q.status ? q.status.split(',') : null, q.platform ?? null, q.campaignId ?? null, q.from ?? null, q.to ?? null, q.q || null, q.limit],
      )
    ).rows);
    return { posts: rows.map(mapPost) };
  });

  app.post('/orgs/:orgId/workspaces/:wsId/posts', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    const b = fields.partial().required({ title: true, platform: true }).extend({ status: z.enum(['idea', 'draft']).default('draft'), scheduledAt: z.string().datetime({ offset: true }).nullish() }).parse(req.body);
    const row = await tenant(ctx, async (db) => {
      const c = await loadCompany(db, (req.params as any).wsId);
      if (!c) throw notFound('Company');
      await checkRefs(db, c.ws.id, b.mediaIds, b.designId);
      const r = await insertPost(db, c, ctx.orgId, ctx.user.id, b);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'post.created', targetType: 'post', targetId: r.id, data: { title: r.title, platform: r.platform }, ip: req.ip });
      return r;
    });
    return { post: mapPost(row) };
  });

  app.get('/orgs/:orgId/posts/:id', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    return tenant(ctx, async (db) => {
      const p = await getPost(db, ctx, (req.params as any).id);
      const versions = (await db.query('select v.version, v.note, v.created_at, u.name from post_versions v left join users u on u.id = v.actor_id where v.post_id = $1 order by v.version desc limit 50', [p.id])).rows;
      const reviews = (await db.query('select r.id, r.kind, r.body, r.created_at, u.name from post_reviews r left join users u on u.id = r.user_id where r.post_id = $1 order by r.id desc limit 100', [p.id])).rows;
      return { post: mapPost(p), versions, reviews };
    });
  });

  app.patch('/orgs/:orgId/posts/:id', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    const b = fields.partial().extend({ version: z.number().int().optional(), scheduledAt: z.string().datetime({ offset: true }).nullable().optional() }).parse(req.body) as Record<string, any>;
    return tenant(ctx, async (db) => {
      let row = await getPost(db, ctx, (req.params as any).id, true);
      if (b.version !== undefined && b.version !== row.version) throw new HttpError(409, 'VERSION', 'Someone else changed this post. Reload it and try again.');
      await checkRefs(db, row.workspace_id, b.mediaIds, b.designId);
      const changes: Record<string, unknown> = {};
      for (const [k, col] of Object.entries(COL)) if (b[k] !== undefined && JSON.stringify(b[k]) !== JSON.stringify(row[col])) changes[col] = b[k];
      let sentBack = false;
      if (Object.keys(changes).length) {
        const s = await saveContent(db, ctx, row, changes, 'Edited');
        row = s.post;
        sentBack = s.sentBack;
        await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'post.edited', targetType: 'post', targetId: row.id, data: { version: row.version, fields: Object.keys(changes), sentBack }, ip: req.ip });
      }
      if (b.scheduledAt !== undefined) {
        if (['published', 'publishing', 'archived'].includes(row.status)) throw badRequest('This post can no longer be moved');
        if (row.status === 'scheduled' && !ctx.can('content.schedule')) throw forbidden();
        if (row.status === 'scheduled' && (!b.scheduledAt || Date.parse(b.scheduledAt) < Date.now() - 60_000)) throw badRequest('Choose a time in the future');
        const moved = (await db.query('update posts set scheduled_at = $2, due_notified_at = null, updated_at = now() where id = $1 returning *', [row.id, b.scheduledAt])).rows[0];
        row = { ...moved, thumb_id: row.thumb_id };
        await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'post.moved', targetType: 'post', targetId: row.id, data: { scheduledAt: b.scheduledAt }, ip: req.ip });
      }
      return { post: mapPost(row), sentBack };
    });
  });

  app.post('/orgs/:orgId/posts/:id/transition', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    const b = transitionBody.parse(req.body);
    humanOnly(ctx, b.to);
    return tenant(ctx, async (db) => ({ post: mapPost(await transition(db, ctx, await getPost(db, ctx, (req.params as any).id, true), b, req.ip)) }));
  });

  app.post('/orgs/:orgId/posts/:id/verify', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.verify');
    humanOnly(ctx, 'verified');
    const { note } = z.object({ note: z.string().trim().min(3, 'Say which source you checked').max(1000) }).parse(req.body);
    return tenant(ctx, async (db) => {
      const p = await getPost(db, ctx, (req.params as any).id, true);
      const r = (await db.query('update posts set human_verified_by = $2, human_verified_at = now(), updated_at = now() where id = $1 returning *', [p.id, ctx.user.id])).rows[0];
      await db.query("insert into post_reviews (org_id, workspace_id, post_id, kind, body, user_id) values ($1,$2,$3,'verified',$4,$5)", [ctx.orgId, p.workspace_id, p.id, note, ctx.user.id]);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'post.verified', targetType: 'post', targetId: p.id, data: { note, version: p.version }, ip: req.ip });
      return { post: mapPost({ ...r, thumb_id: p.thumb_id }) };
    });
  });

  app.post('/orgs/:orgId/posts/:id/comments', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    if (!ctx.can('content.write') && !ctx.can('content.approve')) throw forbidden();
    const { body } = z.object({ body: z.string().trim().min(1).max(2000) }).parse(req.body);
    return tenant(ctx, async (db) => {
      const p = await getPost(db, ctx, (req.params as any).id);
      await db.query("insert into post_reviews (org_id, workspace_id, post_id, kind, body, user_id) values ($1,$2,$3,'comment',$4,$5)", [ctx.orgId, p.workspace_id, p.id, body, ctx.user.id]);
      return { ok: true };
    });
  });

  // The suggestion is returned, not saved: the person decides whether to keep it.
  app.post('/orgs/:orgId/posts/:id/regenerate', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    if (!ctx.can('ai.use')) throw forbidden();
    const b = z.object({ section: z.enum(SECTIONS), instruction: z.string().trim().max(500).optional(), language: z.string().trim().max(40).optional(), draft: fields.partial().optional() }).parse(req.body);
    const { p, c } = await tenant(ctx, async (db) => {
      const row = await getPost(db, ctx, (req.params as any).id);
      return { p: { ...row, ...b.draft }, c: (await loadCompany(db, row.workspace_id))! };
    });
    const r = await regenerateSection({ orgId: ctx.orgId, workspaceId: c.ws.id, actorId: ctx.user.id, purpose: `rewrite:${b.section}` }, c, p, b.section as Section, b.instruction, b.language).catch(aiError);
    return { value: b.section === 'hashtags' ? r.value.split(/[\s,]+/).map(cleanHashtag).filter(Boolean) : r.value, meta: r.meta };
  });

  app.post('/orgs/:orgId/posts/:id/rollback', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    const { version } = z.object({ version: z.number().int().min(1) }).parse(req.body);
    return tenant(ctx, async (db) => {
      const p = await getPost(db, ctx, (req.params as any).id, true);
      const v = (await db.query('select snapshot from post_versions where post_id = $1 and version = $2', [p.id, version])).rows[0];
      if (!v) throw notFound('Version');
      const s = await saveContent(db, ctx, p, Object.fromEntries(SNAPSHOT_FIELDS.map((f) => [f, v.snapshot[f] ?? (['hashtags', 'media_ids'].includes(f) ? [] : null)])), `Restored version ${version}`);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'post.restored', targetType: 'post', targetId: p.id, data: { version }, ip: req.ip });
      return { post: mapPost(s.post), sentBack: s.sentBack };
    });
  });

  // Copies to other platforms, or a series on later dates. Copies start as drafts and need their own approval.
  app.post('/orgs/:orgId/posts/:id/duplicate', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    const b = z.object({ platforms: z.array(z.string().refine((p) => PLATFORM_IDS.includes(p))).max(10).optional(), repeat: z.object({ every: z.enum(['day', 'week', 'month']), times: z.number().int().min(1).max(52) }).optional() }).parse(req.body ?? {});
    return tenant(ctx, async (db) => {
      const p = await getPost(db, ctx, (req.params as any).id);
      const c = (await loadCompany(db, p.workspace_id))!;
      if (b.repeat && !p.scheduled_at) throw badRequest('Give the post a date first, then repeat it');
      const tz = c.ws.timezone;
      const series = b.repeat ? randomUUID() : null;
      const dates: (Date | null)[] = b.repeat
        ? Array.from({ length: b.repeat.times }, (_, i) => {
            const d = dateInZone(p.scheduled_at, tz);
            let next = addDays(d, (i + 1) * (b.repeat!.every === 'week' ? 7 : 1));
            if (b.repeat!.every === 'month') {
              const [y, m, day] = d.split('-').map(Number);
              const last = new Date(Date.UTC(y, m + i + 1, 0)).getUTCDate();
              next = new Date(Date.UTC(y, m + i, Math.min(day, last))).toISOString().slice(0, 10);
            }
            return zonedToUtc(next, timeInZone(p.scheduled_at, tz), tz); // same local time, also across daylight saving
          })
        : [p.scheduled_at];
      const out = [];
      for (const pf of b.platforms?.length ? b.platforms : [p.platform]) {
        for (const at of dates) {
          out.push(await insertPost(db, c, ctx.orgId, ctx.user.id, {
            title: series || b.platforms?.length ? p.title : `${p.title} (copy)`.slice(0, 200), platform: pf, contentType: p.content_type, language: p.language, hook: p.hook, caption: p.caption, cta: p.cta, hashtags: p.hashtags,
            linkUrl: p.link_url, imagePrompt: p.image_prompt, mediaIds: p.media_ids, designId: p.design_id, scheduledAt: at, campaignId: p.campaign_id, seriesId: series,
          }));
        }
      }
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'post.duplicated', targetType: 'post', targetId: p.id, data: { copies: out.length }, ip: req.ip });
      return { posts: out.map(mapPost) };
    });
  });

  // Every post is checked on its own; one refusal never stops the others.
  app.post('/orgs/:orgId/posts/bulk', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    const b = z.object({ ids: z.array(z.string().uuid()).min(1).max(100), to: z.enum(['pending_approval', 'approved', 'scheduled', 'draft', 'archived']).optional(), shiftDays: z.number().int().min(-60).max(60).optional() }).parse(req.body);
    if (b.to) humanOnly(ctx, b.to);
    const results: { id: string; ok: boolean; message?: string }[] = [];
    for (const id of b.ids) {
      try {
        await tenant(ctx, async (db) => {
          const p = await getPost(db, ctx, id, true);
          if (b.shiftDays) {
            if (!ctx.can(p.status === 'scheduled' ? 'content.schedule' : 'content.write')) throw forbidden();
            if (!p.scheduled_at) throw badRequest('No date yet');
            if (['published', 'publishing'].includes(p.status)) throw badRequest('Already published');
            const tz = (await db.query('select timezone from workspaces where id = $1', [p.workspace_id])).rows[0].timezone;
            const at = zonedToUtc(addDays(dateInZone(p.scheduled_at, tz), b.shiftDays), timeInZone(p.scheduled_at, tz), tz);
            if (p.status === 'scheduled' && +at < Date.now()) throw badRequest('That date is in the past');
            await db.query('update posts set scheduled_at = $2, due_notified_at = null, updated_at = now() where id = $1', [p.id, at]);
            await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'post.moved', targetType: 'post', targetId: p.id, data: { scheduledAt: at.toISOString() }, ip: req.ip });
          }
          if (b.to) await transition(db, ctx, p, transitionBody.parse({ to: b.to }), req.ip);
        });
        results.push({ id, ok: true });
      } catch (err) {
        if (!(err instanceof HttpError)) throw err;
        results.push({ id, ok: false, message: err.message });
      }
    }
    return { results };
  });

  app.get('/orgs/:orgId/calendar/issues', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    const q = z.object({ workspaceId: z.string().uuid().optional(), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), tz: z.string().max(64).refine(isTimeZone).default('UTC') }).parse(req.query);
    const rows = await tenant(ctx, async (db) => (
      await db.query(
        `select id, workspace_id, platform, title, caption, scheduled_at, status from posts where status not in ('archived', 'published', 'failed') and ($1::uuid[] is null or workspace_id = any($1))
           and scheduled_at >= $2 and scheduled_at < $3 order by scheduled_at limit 400`,
        [companyFilter(ctx, q.workspaceId), zonedToUtc(q.from, '00:00', q.tz), zonedToUtc(addDays(q.to, 1), '00:00', q.tz)],
      )
    ).rows);
    return { issues: calendarIssues(rows.map((r) => ({ id: r.id, workspaceId: r.workspace_id, platform: r.platform, title: r.title, caption: r.caption, scheduledAt: r.scheduled_at.toISOString(), status: r.status })), q).slice(0, 100) };
  });
}
