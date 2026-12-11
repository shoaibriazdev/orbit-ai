import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { can } from '@aisos/core';
import { writeAudit } from '@aisos/db';
import { forbidden, notFound } from '../lib/errors';
import { getWorkspace, orgAccess, parseUuid, tenant } from '../lib/tenancy';

const boolQuery = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

const wsFields = {
  name: z.string().trim().min(1).max(120),
  industry: z.string().trim().max(120).nullish(),
  website: z.string().trim().url().max(300).nullish().or(z.literal('').transform(() => null)),
  country: z.string().trim().max(80).nullish(),
  timezone: z.string().trim().max(64).optional(),
  defaultLanguage: z.string().trim().max(16).optional(),
};

const brandBody = z.object({
  tagline: z.string().max(300).nullish(),
  description: z.string().max(5000).nullish(),
  voice: z.string().max(3000).nullish(),
  audience: z.string().max(3000).nullish(),
  colors: z.array(z.object({ name: z.string().max(40), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/) })).max(12).default([]),
  fonts: z.array(z.string().max(80)).max(6).default([]),
  languages: z.array(z.string().max(32)).max(10).default([]),
  doSay: z.array(z.string().max(300)).max(50).default([]),
  dontSay: z.array(z.string().max(300)).max(50).default([]),
});

function mapWs(w: any) {
  return {
    id: w.id,
    name: w.name,
    industry: w.industry,
    website: w.website,
    country: w.country,
    timezone: w.timezone,
    defaultLanguage: w.default_language,
    operatingMode: w.operating_mode,
    status: w.status,
    createdAt: w.created_at,
  };
}

function mapBrand(b: any) {
  if (!b) return null;
  return {
    tagline: b.tagline,
    description: b.description,
    voice: b.voice,
    audience: b.audience,
    colors: b.colors,
    fonts: b.fonts,
    languages: b.languages,
    doSay: b.do_say,
    dontSay: b.dont_say,
    updatedAt: b.updated_at,
  };
}

export async function workspaceRoutes(app: FastifyInstance) {
  app.get('/orgs/:orgId/workspaces', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'workspace.read');
    const { includeArchived } = z.object({ includeArchived: boolQuery }).parse(req.query);
    const rows = await tenant(ctx, async (db) =>
      (await db.query(`select * from workspaces where ($1 or status = 'active') order by created_at`, [includeArchived])).rows,
    );
    return { workspaces: rows.map(mapWs) };
  });

  app.post('/orgs/:orgId/workspaces', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'workspace.create');
    const body = z.object(wsFields).parse(req.body);
    const ws = await tenant(ctx, async (db) => {
      const r = await db.query(
        `insert into workspaces (org_id, name, industry, website, country, timezone, default_language)
         values ($1,$2,$3,$4,$5,coalesce($6,'UTC'),coalesce($7,'en')) returning *`,
        [ctx.orgId, body.name, body.industry ?? null, body.website ?? null, body.country ?? null, body.timezone ?? null, body.defaultLanguage ?? null],
      );
      await db.query('insert into brand_profiles (workspace_id, org_id) values ($1,$2)', [r.rows[0].id, ctx.orgId]);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'company.created', targetType: 'workspace', targetId: r.rows[0].id, data: { name: body.name }, ip: req.ip });
      return r.rows[0];
    });
    return { workspace: mapWs(ws) };
  });

  app.get('/orgs/:orgId/workspaces/:wsId', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'workspace.read');
    return tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const brand = (await db.query('select * from brand_profiles where workspace_id = $1', [ws.id])).rows[0];
      return { workspace: mapWs(ws), brand: mapBrand(brand) };
    });
  });

  app.patch('/orgs/:orgId/workspaces/:wsId', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'workspace.update');
    const body = z
      .object({
        ...Object.fromEntries(Object.entries(wsFields).map(([k, v]) => [k, (v as z.ZodTypeAny).optional()])),
        operatingMode: z.enum(['manual', 'assisted', 'autonomous']).optional(),
        status: z.enum(['active', 'archived']).optional(),
      })
      .parse(req.body) as Record<string, any>;
    if (body.operatingMode === 'autonomous' && !can(ctx.role, 'autopilot.control')) throw forbidden('Only autopilot controllers can enable autonomous mode');
    const ws = await tenant(ctx, async (db) => {
      const cur = await getWorkspace(db, (req.params as any).wsId);
      const cols: Record<string, string> = {
        name: 'name', industry: 'industry', website: 'website', country: 'country', timezone: 'timezone',
        defaultLanguage: 'default_language', operatingMode: 'operating_mode', status: 'status',
      };
      const sets: string[] = [];
      const vals: unknown[] = [cur.id];
      for (const [k, col] of Object.entries(cols)) {
        if (body[k] !== undefined) {
          vals.push(body[k]);
          sets.push(`${col} = $${vals.length}`);
        }
      }
      if (sets.length === 0) return cur;
      const r = await db.query(`update workspaces set ${sets.join(', ')}, updated_at = now() where id = $1 returning *`, vals);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'company.updated', targetType: 'workspace', targetId: cur.id, data: body, ip: req.ip });
      return r.rows[0];
    });
    return { workspace: mapWs(ws) };
  });

  app.put('/orgs/:orgId/workspaces/:wsId/brand', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'brand.update');
    const b = brandBody.parse(req.body);
    const brand = await tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const r = await db.query(
        `insert into brand_profiles (workspace_id, org_id, tagline, description, voice, audience, colors, fonts, languages, do_say, dont_say, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, now())
         on conflict (workspace_id) do update set tagline = excluded.tagline, description = excluded.description, voice = excluded.voice,
           audience = excluded.audience, colors = excluded.colors, fonts = excluded.fonts, languages = excluded.languages,
           do_say = excluded.do_say, dont_say = excluded.dont_say, updated_at = now()
         returning *`,
        [ws.id, ctx.orgId, b.tagline ?? null, b.description ?? null, b.voice ?? null, b.audience ?? null, JSON.stringify(b.colors), JSON.stringify(b.fonts), b.languages, b.doSay, b.dontSay],
      );
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'brand.updated', targetType: 'workspace', targetId: ws.id, ip: req.ip });
      return r.rows[0];
    });
    return { brand: mapBrand(brand) };
  });

  // --- Knowledge base ---
  const kbKinds = ['fact', 'service', 'product', 'price', 'faq', 'policy', 'location', 'contact', 'other'] as const;
  const mapKb = (k: any) => ({
    id: k.id, kind: k.kind, title: k.title, content: k.content, sourceUrl: k.source_url, verified: k.verified,
    verifiedAt: k.verified_at, verifiedByName: k.verified_by_name ?? null, status: k.status, createdAt: k.created_at, updatedAt: k.updated_at,
  });

  app.get('/orgs/:orgId/workspaces/:wsId/kb', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'workspace.read');
    const q = z.object({ kind: z.enum(kbKinds).optional(), q: z.string().max(100).optional(), includeArchived: boolQuery }).parse(req.query);
    return tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const r = await db.query(
        `select k.*, u.name as verified_by_name from kb_items k left join users u on u.id = k.verified_by
          where k.workspace_id = $1 and ($2::text is null or k.kind = $2) and ($3 or k.status = 'active')
            and ($4::text is null or k.title ilike '%' || $4 || '%' or k.content ilike '%' || $4 || '%')
          order by k.kind, k.title`,
        [ws.id, q.kind ?? null, q.includeArchived, q.q ?? null],
      );
      return { items: r.rows.map(mapKb) };
    });
  });

  const kbBody = z.object({
    kind: z.enum(kbKinds),
    title: z.string().trim().min(1).max(200),
    content: z.string().trim().min(1).max(10000),
    sourceUrl: z.string().trim().url().max(500).nullish().or(z.literal('').transform(() => null)),
    verified: z.boolean().optional(),
  });

  app.post('/orgs/:orgId/workspaces/:wsId/kb', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'kb.write');
    const body = kbBody.parse(req.body);
    if (body.verified && !can(ctx.role, 'kb.verify')) throw forbidden('You cannot mark knowledge as verified');
    const item = await tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const r = await db.query(
        `insert into kb_items (org_id, workspace_id, kind, title, content, source_url, verified, verified_by, verified_at, created_by)
         values ($1,$2,$3,$4,$5,$6,$7, case when $7 then $8::uuid end, case when $7 then now() end, $8) returning *`,
        [ctx.orgId, ws.id, body.kind, body.title, body.content, body.sourceUrl ?? null, body.verified ?? false, ctx.user.id],
      );
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'kb.created', targetType: 'kb_item', targetId: r.rows[0].id, data: { kind: body.kind, title: body.title }, ip: req.ip });
      return r.rows[0];
    });
    return { item: mapKb(item) };
  });

  app.patch('/orgs/:orgId/workspaces/:wsId/kb/:itemId', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'kb.write');
    const body = kbBody.partial().extend({ status: z.enum(['active', 'archived']).optional() }).parse(req.body);
    if (body.verified !== undefined && !can(ctx.role, 'kb.verify')) throw forbidden('You cannot change verification');
    const item = await tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const id = parseUuid((req.params as any).itemId, 'Knowledge item');
      const cur = (await db.query('select * from kb_items where id = $1 and workspace_id = $2', [id, ws.id])).rows[0];
      if (!cur) throw notFound('Knowledge item');
      const contentChanged = (body.content !== undefined && body.content !== cur.content) || (body.title !== undefined && body.title !== cur.title);
      // Editing content removes verification unless the editor re-verifies in the same request.
      const verified = body.verified ?? (contentChanged ? false : cur.verified);
      const r = await db.query(
        `update kb_items set kind = coalesce($2, kind), title = coalesce($3, title), content = coalesce($4, content),
           source_url = case when $5::boolean then $6 else source_url end, status = coalesce($7, status),
           verified = $8, verified_by = case when $8 then coalesce(case when $9::boolean then $10::uuid end, verified_by) end,
           verified_at = case when $8 then coalesce(case when $9::boolean then now() end, verified_at) end, updated_at = now()
         where id = $1 returning *`,
        [id, body.kind ?? null, body.title ?? null, body.content ?? null, body.sourceUrl !== undefined, body.sourceUrl ?? null, body.status ?? null, verified, body.verified === true, ctx.user.id],
      );
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'kb.updated', targetType: 'kb_item', targetId: id, data: { verified, status: body.status ?? null }, ip: req.ip });
      return r.rows[0];
    });
    return { item: mapKb(item) };
  });
}
