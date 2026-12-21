import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isTimeZone } from '@aisos/core';
import { writeAudit } from '@aisos/db';
import { forbidden, notFound } from '../lib/errors';
import { stableMediaPath } from '../lib/storage';
import { getWorkspace, orgAccess, parseUuid, tenant } from '../lib/tenancy';

const boolQuery = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

const wsFields = {
  name: z.string().trim().min(1).max(120),
  industry: z.string().trim().max(120).nullish(),
  website: z.string().trim().url().max(300).nullish().or(z.literal('').transform(() => null)),
  country: z.string().trim().max(80).nullish(),
  timezone: z.string().trim().max(64).refine(isTimeZone, 'Unknown time zone').optional(),
  defaultLanguage: z.string().trim().max(16).optional(),
  contentPolicy: z.enum(['general', 'healthcare', 'news']).optional(),
};
const hexColors = z.array(z.object({ name: z.string().max(40), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/) })).max(12);

const brandBody = z.object({
  tagline: z.string().max(300).nullish(),
  description: z.string().max(5000).nullish(),
  voice: z.string().max(3000).nullish(),
  audience: z.string().max(3000).nullish(),
  colors: hexColors.default([]),
  fonts: z.array(z.string().max(80)).max(6).default([]),
  languages: z.array(z.string().max(32)).max(10).default([]),
  doSay: z.array(z.string().max(300)).max(50).default([]),
  dontSay: z.array(z.string().max(300)).max(50).default([]),
  contact: z.object({ phone: z.string().max(120), email: z.string().max(160), address: z.string().max(300), handle: z.string().max(80), hours: z.string().max(160) }).partial().optional(),
  socialLinks: z.record(z.string().max(30), z.string().url().max(300)).optional(),
  services: z.array(z.string().max(160)).max(60).optional(),
  hashtags: z.array(z.string().max(60)).max(30).optional(),
  ctas: z.array(z.string().max(200)).max(20).optional(),
  styleNotes: z.string().max(3000).nullish(),
  designStyle: z.enum(['corporate', 'authority', 'news']).optional(),
  logoAssetId: z.string().uuid().nullish(),
  logoLightAssetId: z.string().uuid().nullish(),
  iconAssetId: z.string().uuid().nullish(),
});

function mapWs(w: any) {
  return {
    iconUrl: w.icon_asset_id ? stableMediaPath(w.org_id, w.icon_asset_id, 160) : null,
    primaryColor: w.brand_colors?.[0]?.hex ?? null,
    id: w.id,
    name: w.name,
    industry: w.industry,
    website: w.website,
    country: w.country,
    timezone: w.timezone,
    defaultLanguage: w.default_language,
    operatingMode: w.operating_mode,
    contentPolicy: w.content_policy,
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
    contact: b.contact, socialLinks: b.social_links, services: b.services, hashtags: b.hashtags, ctas: b.ctas, styleNotes: b.style_notes, designStyle: b.design_style,
    logoAssetId: b.logo_asset_id, logoLightAssetId: b.logo_light_asset_id, iconAssetId: b.icon_asset_id,
    logoUrl: b.logo_asset_id ? stableMediaPath(b.org_id, b.logo_asset_id, 640) : null,
    logoLightUrl: b.logo_light_asset_id ? stableMediaPath(b.org_id, b.logo_light_asset_id, 640) : null,
    iconUrl: b.icon_asset_id ? stableMediaPath(b.org_id, b.icon_asset_id, 320) : null,
    updatedAt: b.updated_at,
  };
}

export async function workspaceRoutes(app: FastifyInstance) {
  app.get('/orgs/:orgId/workspaces', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'workspace.read');
    const { includeArchived } = z.object({ includeArchived: boolQuery }).parse(req.query);
    const rows = await tenant(ctx, async (db) =>
      (await db.query(`select w.*, b.icon_asset_id, b.colors as brand_colors from workspaces w left join brand_profiles b on b.workspace_id = w.id
          where ($1 or w.status = 'active') and ($2::uuid[] is null or w.id = any($2)) order by w.created_at`, [includeArchived, ctx.workspaceIds])).rows,
    );
    return { workspaces: rows.map(mapWs) };
  });

  app.post('/orgs/:orgId/workspaces', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'workspace.create');
    const body = z.object(wsFields).parse(req.body);
    const ws = await tenant(ctx, async (db) => {
      const r = await db.query(
        `insert into workspaces (org_id, name, industry, website, country, timezone, default_language, content_policy)
         values ($1,$2,$3,$4,$5,coalesce($6,'UTC'),coalesce($7,'en'),coalesce($8,'general')) returning *`,
        [ctx.orgId, body.name, body.industry ?? null, body.website ?? null, body.country ?? null, body.timezone ?? null, body.defaultLanguage ?? null, body.contentPolicy ?? null],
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
    if (body.operatingMode === 'autonomous' && !ctx.can('autopilot.control')) throw forbidden('Only autopilot controllers can enable autonomous mode');
    const ws = await tenant(ctx, async (db) => {
      const cur = await getWorkspace(db, (req.params as any).wsId);
      const cols: Record<string, string> = {
        name: 'name', industry: 'industry', website: 'website', country: 'country', timezone: 'timezone',
        defaultLanguage: 'default_language', contentPolicy: 'content_policy', operatingMode: 'operating_mode', status: 'status',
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
      const assets = [b.logoAssetId, b.logoLightAssetId, b.iconAssetId].filter(Boolean);
      if (assets.length && (await db.query("select count(*)::int n from media_assets where workspace_id = $1 and kind = 'image' and id = any($2)", [ws.id, assets])).rows[0].n !== new Set(assets).size) throw notFound('Logo');
      // Fields that were not sent keep their value.
      await db.query(
        `insert into brand_profiles (workspace_id, org_id) values ($1,$2) on conflict (workspace_id) do nothing`, [ws.id, ctx.orgId]);
      await db.query(
        `update brand_profiles set contact = coalesce($2, contact), social_links = coalesce($3, social_links), services = coalesce($4, services), hashtags = coalesce($5, hashtags),
           ctas = coalesce($6, ctas), style_notes = case when $7 then $8 else style_notes end, design_style = coalesce($9, design_style),
           logo_asset_id = case when $10 then $11::uuid else logo_asset_id end, logo_light_asset_id = case when $12 then $13::uuid else logo_light_asset_id end, icon_asset_id = case when $14 then $15::uuid else icon_asset_id end
         where workspace_id = $1`,
        [ws.id, b.contact ? JSON.stringify(b.contact) : null, b.socialLinks ? JSON.stringify(b.socialLinks) : null, b.services ?? null, b.hashtags ?? null, b.ctas ?? null, b.styleNotes !== undefined, b.styleNotes ?? null, b.designStyle ?? null,
          b.logoAssetId !== undefined, b.logoAssetId ?? null, b.logoLightAssetId !== undefined, b.logoLightAssetId ?? null, b.iconAssetId !== undefined, b.iconAssetId ?? null]);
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
    if (body.verified && (!ctx.can('kb.verify') || ctx.user.tokenId)) throw forbidden('Only a person can mark knowledge as checked');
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
    if (body.verified !== undefined && (!ctx.can('kb.verify') || ctx.user.tokenId)) throw forbidden('Only a person can change whether knowledge is checked');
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
