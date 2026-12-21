import type { FastifyInstance } from 'fastify';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { z } from 'zod';
import { PLATFORM_IDS } from '@aisos/core';
import { writeAudit, type Db } from '@aisos/db';
import { BLANK_CONTENT, buildCarousel, TEMPLATES, validateDoc, type Doc } from '@aisos/design';
import { brandInput, insertPost, loadCompany, writeCarousel } from '@aisos/engine';
import { badRequest, HttpError, notFound } from '../lib/errors';
import { saveAsset } from '../lib/assets';
import { stableMediaPath } from '../lib/storage';
import { getWorkspace, orgAccess, parseUuid, tenant } from '../lib/tenancy';
import { aiError } from './ai';
import { mapAsset } from './media';

const run = promisify(execFile);
const docSchema = z.custom<Doc>(validateDoc, 'This is not a valid design file');
const size = { width: z.number().int().min(200).max(4000).default(1080), height: z.number().int().min(200).max(4000).default(1350) };
const mapDesign = (d: any, full = false) => ({
  id: d.id, workspaceId: d.workspace_id, name: d.name, templateId: d.template_id, version: d.version, status: d.status, createdAt: d.created_at, updatedAt: d.updated_at,
  slides: d.slide_count ?? d.doc?.slides?.length ?? 0, thumbUrl: d.thumb_asset_id ? stableMediaPath(d.org_id, d.thumb_asset_id, 640) : null, width: d.w ?? d.doc?.width, height: d.h ?? d.doc?.height, ...(full ? { doc: d.doc } : {}),
});

/** Pictures in a design must come from the same company. Returns their links for the editor. */
async function docMedia(db: Db, orgId: string, wsId: string, doc: Doc, strict: boolean): Promise<Record<string, string>> {
  const ids = new Set<string>([doc.theme.logoId, doc.theme.logoLightId].filter((x): x is string => !!x));
  for (const s of doc.slides) for (const e of s.els) if (e.t === 'image' && e.assetId) ids.add(e.assetId);
  const found = (await db.query("select id from media_assets where workspace_id = $1 and kind = 'image' and id = any($2)", [wsId, [...ids]])).rows.map((r) => r.id);
  if (strict && found.length !== ids.size) throw badRequest('This design uses a picture that does not belong to this company');
  return Object.fromEntries(found.map((id) => [id, stableMediaPath(orgId, id)]));
}

export async function designRoutes(app: FastifyInstance) {
  const base = '/orgs/:orgId/workspaces/:wsId';
  const load = async (db: Db, req: any) => {
    const ws = await getWorkspace(db, req.params.wsId);
    const d = (await db.query('select * from designs where id = $1 and workspace_id = $2', [parseUuid(req.params.id, 'Design'), ws.id])).rows[0];
    if (!d) throw notFound('Design');
    return d;
  };
  const insert = async (db: Db, orgId: string, wsId: string, userId: string, name: string, doc: Doc) =>
    (await db.query('insert into designs (org_id, workspace_id, name, doc, template_id, created_by, updated_by) values ($1,$2,$3,$4,$5,$6,$6) returning *', [orgId, wsId, name.slice(0, 160), JSON.stringify(doc), doc.templateId, userId])).rows[0];

  app.get(`${base}/designs`, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    return tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const rows = (await db.query(
        `select id, org_id, workspace_id, name, template_id, version, status, thumb_asset_id, created_at, updated_at, jsonb_array_length(doc->'slides') slide_count, (doc->>'width')::int w, (doc->>'height')::int h
           from designs where workspace_id = $1 and status = any($2) order by updated_at desc limit 200`, [ws.id, (req.query as any)?.includeArchived === 'true' ? ['active', 'archived'] : ['active']])).rows;
      return { designs: rows.map((d) => mapDesign(d)) };
    });
  });

  app.post(`${base}/designs`, { bodyLimit: 4_000_000 }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'design.write');
    const b = z.object({ name: z.string().trim().min(1).max(160).default('Untitled carousel'), templateId: z.string().max(60).optional(), doc: docSchema.optional(), ...size }).parse(req.body);
    return tenant(ctx, async (db) => {
      const c = await loadCompany(db, (req.params as any).wsId);
      if (!c) throw notFound('Company');
      const doc = b.doc ?? buildCarousel(BLANK_CONTENT, b.templateId ?? TEMPLATES.find((t) => t.style === c.brand?.design_style)?.id ?? TEMPLATES[0].id, brandInput(c), { w: b.width, h: b.height });
      await docMedia(db, ctx.orgId, c.ws.id, doc, true);
      return { design: mapDesign(await insert(db, ctx.orgId, c.ws.id, ctx.user.id, b.name, doc), true) };
    });
  });

  // One topic in, a finished branded carousel out.
  app.post(`${base}/designs/generate`, { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'design.write');
    const b = z.object({
      topic: z.string().trim().min(4).max(1000), slides: z.number().int().min(3).max(12).default(7), language: z.string().trim().max(40).default('English'), notes: z.string().trim().max(1500).optional(),
      templateId: z.string().max(60).optional(), platform: z.string().refine((p) => PLATFORM_IDS.includes(p)).optional(), ...size,
    }).parse(req.body);
    const c = await tenant(ctx, (db) => loadCompany(db, (req.params as any).wsId));
    if (!c) throw notFound('Company');
    const r = await writeCarousel({ orgId: ctx.orgId, workspaceId: c.ws.id, actorId: ctx.user.id }, c, b).catch(aiError);
    return tenant(ctx, async (db) => {
      const d = await insert(db, ctx.orgId, c.ws.id, ctx.user.id, r.content.title || b.topic, r.doc);
      const post = b.platform
        ? await insertPost(db, c, ctx.orgId, ctx.user.id, { title: r.content.title || b.topic.slice(0, 160), platform: b.platform, contentType: 'carousel', language: b.language, status: 'generated', caption: r.caption, hashtags: r.hashtags, designId: d.id, aiMeta: r.meta })
        : null;
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'design.generated', targetType: 'design', targetId: d.id, data: { slides: r.doc.slides.length, ...r.meta }, ip: req.ip });
      return { design: mapDesign(d, true), caption: r.caption, hashtags: r.hashtags, meta: r.meta, postId: post?.id ?? null };
    });
  });

  app.get(`${base}/designs/:id`, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    return tenant(ctx, async (db) => {
      const d = await load(db, req);
      const c = (await loadCompany(db, d.workspace_id))!;
      const fonts = (await db.query("select id, filename from media_assets where workspace_id = $1 and kind = 'font' and status = 'active' order by created_at", [d.workspace_id])).rows;
      return {
        design: mapDesign(d, true), brand: brandInput(c), media: await docMedia(db, ctx.orgId, d.workspace_id, d.doc, false),
        fonts: fonts.map((f) => ({ id: f.id, family: f.filename.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _-]/gu, ''), url: stableMediaPath(ctx.orgId, f.id) })),
      };
    });
  });

  app.put(`${base}/designs/:id`, { bodyLimit: 4_000_000 }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'design.write');
    const b = z.object({ doc: docSchema.optional(), name: z.string().trim().min(1).max(160).optional(), version: z.number().int(), checkpoint: z.boolean().default(false), thumbAssetId: z.string().uuid().optional() }).parse(req.body);
    return tenant(ctx, async (db) => {
      const d = await load(db, req);
      if (d.version !== b.version) throw new HttpError(409, 'VERSION', 'This design was changed in another window. Reload it to continue.');
      if (b.doc) await docMedia(db, ctx.orgId, d.workspace_id, b.doc, true);
      if (b.thumbAssetId && !(await db.query('select 1 from media_assets where id = $1 and workspace_id = $2', [b.thumbAssetId, d.workspace_id])).rowCount) throw notFound('Media');
      // Autosave keeps one restore point every five minutes; "Save version" always adds one.
      const last = (await db.query('select created_at from design_versions where design_id = $1 order by version desc limit 1', [d.id])).rows[0];
      if (b.doc && (b.checkpoint || !last || Date.now() - +last.created_at > 5 * 60_000)) {
        await db.query('insert into design_versions (org_id, design_id, version, name, doc, actor_id) values ($1,$2,$3,$4,$5,$6) on conflict do nothing', [ctx.orgId, d.id, d.version, d.name, JSON.stringify(d.doc), ctx.user.id]);
      }
      const r = (await db.query(
        `update designs set doc = coalesce($3, doc), name = coalesce($4, name), template_id = case when $3::jsonb is null then template_id else $5 end, thumb_asset_id = coalesce($6, thumb_asset_id),
           version = version + $7, updated_by = $8, updated_at = now() where id = $1 and version = $2 returning *`,
        [d.id, b.version, b.doc ? JSON.stringify(b.doc) : null, b.name ?? null, b.doc?.templateId ?? null, b.thumbAssetId ?? null, b.doc ? 1 : 0, ctx.user.id])).rows[0];
      if (!r) throw new HttpError(409, 'VERSION', 'This design was changed in another window. Reload it to continue.');
      // A changed picture means an approved post must be looked at again.
      if (b.doc) {
        const back = (await db.query("update posts set status = 'draft', approved_by = null, approved_at = null, updated_at = now() where design_id = $1 and status in ('approved', 'scheduled', 'pending_approval') returning id", [d.id])).rows;
        for (const p of back) await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'post.sent_back', targetType: 'post', targetId: p.id, data: { reason: 'design changed' }, ip: req.ip });
      }
      return { design: mapDesign(r) };
    });
  });

  app.get(`${base}/designs/:id/versions`, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    return tenant(ctx, async (db) => {
      const d = await load(db, req);
      return { versions: (await db.query('select v.version, v.created_at, u.name from design_versions v left join users u on u.id = v.actor_id where v.design_id = $1 order by v.version desc limit 50', [d.id])).rows };
    });
  });
  app.get(`${base}/designs/:id/versions/:version`, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    return tenant(ctx, async (db) => {
      const d = await load(db, req);
      const v = (await db.query('select doc from design_versions where design_id = $1 and version = $2', [d.id, z.coerce.number().int().parse((req.params as any).version)])).rows[0];
      if (!v) throw notFound('Version');
      return { doc: v.doc };
    });
  });

  app.post(`${base}/designs/:id/archive`, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'design.write');
    return tenant(ctx, async (db) => {
      const { archived } = z.object({ archived: z.boolean().default(true) }).parse(req.body ?? {});
      const d = await load(db, req);
      await db.query('update designs set status = $2, updated_at = now() where id = $1', [d.id, archived ? 'archived' : 'active']);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: archived ? 'design.archived' : 'design.restored', targetType: 'design', targetId: d.id, ip: req.ip });
      return { ok: true };
    });
  });

  // ---------- The company's own saved templates ----------
  app.get(`${base}/templates`, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    return tenant(ctx, async (db) => {
      const c = await loadCompany(db, (req.params as any).wsId);
      if (!c) throw notFound('Company');
      const own = (await db.query("select id, name, doc, created_at from design_templates where workspace_id = $1 and status = 'active' order by created_at desc", [c.ws.id])).rows;
      const media: Record<string, string> = {};
      for (const t of own) Object.assign(media, await docMedia(db, ctx.orgId, c.ws.id, t.doc, false));
      const b = brandInput(c);
      for (const id of [b.logoId, b.logoLightId]) if (id) media[id] = stableMediaPath(ctx.orgId, id, 640);
      return { brand: b, designStyle: c.brand?.design_style ?? 'corporate', own, media };
    });
  });
  app.post(`${base}/templates`, { bodyLimit: 4_000_000 }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'design.write');
    const b = z.object({ name: z.string().trim().min(1).max(120), doc: docSchema }).parse(req.body);
    return tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      await docMedia(db, ctx.orgId, ws.id, b.doc, true);
      const r = await db.query('insert into design_templates (org_id, workspace_id, name, doc, created_by) values ($1,$2,$3,$4,$5) returning id', [ctx.orgId, ws.id, b.name, JSON.stringify(b.doc), ctx.user.id]);
      return { id: r.rows[0].id };
    });
  });
  app.post(`${base}/templates/:id/archive`, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'design.write');
    return tenant(ctx, async (db) => {
      const r = await db.query("update design_templates set status = 'archived' where id = $1 and workspace_id = $2", [parseUuid((req.params as any).id, 'Template'), (req.params as any).wsId]);
      if (!r.rowCount) throw notFound('Template');
      return { ok: true };
    });
  });

  // ---------- Animated MP4: the browser sends the finished slides, FFmpeg joins them ----------
  let rendering = 0;
  app.post(`${base}/designs/:id/video`, { config: { rateLimit: { max: 6, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.upload');
    const d = await tenant(ctx, (db) => load(db, req));
    if (rendering >= 1) throw new HttpError(429, 'BUSY', 'Another video is being made. Try again in a minute.');
    rendering++;
    const dir = await mkdtemp(join(tmpdir(), 'orbit-video-'));
    try {
      let n = 0, seconds = 3.5, w = 0, h = 0;
      for await (const part of req.parts({ limits: { files: 20, fileSize: 25 * 1024 * 1024, fields: 2 } })) {
        if (part.type === 'field') { if (part.fieldname === 'seconds') seconds = Math.min(10, Math.max(1.5, Number(part.value) || 3.5)); continue; }
        const buf = await part.toBuffer();
        const img = sharp(buf);
        const meta = await img.metadata().catch(() => null);
        if (!meta?.width || !meta.height) throw badRequest('A slide could not be read');
        if (!n) { const s = Math.min(1, 1920 / Math.max(meta.width, meta.height)); w = Math.round((meta.width * s) / 2) * 2; h = Math.round((meta.height * s) / 2) * 2; }
        await writeFile(join(dir, `${n++}.png`), await img.resize(w, h, { fit: 'fill' }).png().toBuffer());
      }
      if (!n) throw badRequest('No slides were sent');
      const fade = 0.5;
      const inputs = Array.from({ length: n }, (_, i) => ['-loop', '1', '-t', String(seconds + (i < n - 1 ? fade : 0)), '-i', join(dir, `${i}.png`)]).flat();
      let graph = Array.from({ length: n }, (_, i) => `[${i}:v]fps=30,format=yuv420p,setsar=1[v${i}]`).join(';');
      let last = 'v0';
      for (let i = 1; i < n; i++) { graph += `;[${last}][v${i}]xfade=transition=slideleft:duration=${fade}:offset=${(seconds * i).toFixed(2)}[x${i}]`; last = `x${i}`; }
      const out = join(dir, 'out.mp4');
      await run('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', graph, '-map', `[${last}]`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { timeout: 300_000, maxBuffer: 1e7 })
        .catch((err) => { req.log.error({ err: String(err.stderr ?? err.message).slice(0, 500) }, 'ffmpeg failed'); throw new HttpError(500, 'RENDER_FAILED', err.code === 'ENOENT' ? 'FFmpeg is not installed on the server' : 'The video could not be made'); });
      const asset = await saveAsset(ctx, d.workspace_id, { data: await readFile(out), filename: `${d.name}.mp4`, mime: 'video/mp4', kind: 'video', origin: 'export', license: 'Own design', metadata: { width: w, height: h, durationSec: n * seconds, designId: d.id } }, req.ip);
      return { asset: mapAsset(asset) };
    } finally {
      rendering--;
      await rm(dir, { recursive: true, force: true });
    }
  });
}
