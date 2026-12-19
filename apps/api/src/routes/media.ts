import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { open } from 'node:fs/promises';
import { extname } from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { withTenant, writeAudit } from '@aisos/db';
import { badRequest, HttpError, notFound } from '../lib/errors';
import { QUEUES, queue } from '../lib/queues';
import { absolutePath, objectKey, openRead, saveStream, signedMediaPath, stableMediaPath, thumbnail, verifyMediaSignature } from '../lib/storage';
import { getWorkspace, orgAccess, parseUuid, tenant } from '../lib/tenancy';

const ALLOWED: Record<string, { kind: 'video' | 'image' | 'audio' | 'font' | 'document'; ext: string[] }> = {
  'video/mp4': { kind: 'video', ext: ['.mp4', '.m4v'] },
  'video/quicktime': { kind: 'video', ext: ['.mov'] },
  'video/webm': { kind: 'video', ext: ['.webm'] },
  'video/x-matroska': { kind: 'video', ext: ['.mkv'] },
  'image/jpeg': { kind: 'image', ext: ['.jpg', '.jpeg'] },
  'image/png': { kind: 'image', ext: ['.png'] },
  'image/webp': { kind: 'image', ext: ['.webp'] },
  'audio/mpeg': { kind: 'audio', ext: ['.mp3'] },
  'audio/wav': { kind: 'audio', ext: ['.wav'] },
  'audio/x-wav': { kind: 'audio', ext: ['.wav'] },
  'audio/mp4': { kind: 'audio', ext: ['.m4a'] },
  'font/woff2': { kind: 'font', ext: ['.woff2'] },
  'font/ttf': { kind: 'font', ext: ['.ttf'] },
  'font/otf': { kind: 'font', ext: ['.otf'] },
  'application/pdf': { kind: 'document', ext: ['.pdf'] },
};
/** Browsers often send fonts without a useful type. */
const FONT_TYPES: Record<string, string> = { '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf' };
const MAGIC: Record<string, (b: Buffer) => boolean> = {
  'font/woff2': (b) => b.toString('latin1', 0, 4) === 'wOF2',
  'font/ttf': (b) => b.readUInt32BE(0) === 0x00010000 || b.toString('latin1', 0, 4) === 'true',
  'font/otf': (b) => b.toString('latin1', 0, 4) === 'OTTO',
  'application/pdf': (b) => b.toString('latin1', 0, 5) === '%PDF-',
};

export function cleanFilename(name: string): string {
  return name.replace(/[\\/\x00-\x1f]/g, '_').slice(0, 200) || 'file';
}

export function mapAsset(a: any) {
  const w = a.metadata?.width, h = a.metadata?.height;
  return {
    origin: a.origin, width: w ?? null, height: h ?? null, url: stableMediaPath(a.org_id, a.id), thumbUrl: a.kind === 'image' ? stableMediaPath(a.org_id, a.id, 320) : null,
    id: a.id, workspaceId: a.workspace_id, filename: a.filename, mime: a.mime, kind: a.kind, sizeBytes: Number(a.size_bytes),
    sha256: a.sha256, license: a.license, sourceUrl: a.source_url, tags: a.tags, metadata: a.metadata,
    probeStatus: a.probe_status, probeError: a.probe_error, status: a.status, createdAt: a.created_at,
  };
}

export async function mediaRoutes(app: FastifyInstance) {
  app.post('/orgs/:orgId/workspaces/:wsId/media', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.upload');
    const ws = await tenant(ctx, (db) => getWorkspace(db, (req.params as any).wsId));
    const file = await req.file();
    if (!file) throw badRequest('No file uploaded');
    const ext = extname(file.filename).toLowerCase();
    const mime = FONT_TYPES[ext] ?? file.mimetype;
    const allowed = ALLOWED[mime];
    if (!allowed || !allowed.ext.includes(ext)) {
      file.file.resume();
      throw new HttpError(415, 'UNSUPPORTED_TYPE', `Unsupported file type (${file.mimetype}, ${ext || 'no extension'})`);
    }
    const fields = file.fields as Record<string, any>;
    const license = typeof fields.license?.value === 'string' ? String(fields.license.value).slice(0, 300) : null;
    const sourceUrl = typeof fields.sourceUrl?.value === 'string' && fields.sourceUrl.value ? String(fields.sourceUrl.value).slice(0, 500) : null;
    const tagText = typeof fields.tags?.value === 'string' ? String(fields.tags.value) : '';
    const tags = tagText.split(',').map((t) => t.trim().slice(0, 40)).filter(Boolean).slice(0, 10);
    const origin = fields.origin?.value === 'export' ? 'export' : 'upload';
    const assetId = randomUUID();
    const key = objectKey(ctx.orgId, ws.id, assetId);
    const saved = await saveStream(key, file.file);
    if (file.file.truncated) throw new HttpError(413, 'TOO_LARGE', 'File is larger than the upload limit');
    if (saved.size === 0) throw badRequest('Empty file');
    const probed = allowed.kind === 'image' || allowed.kind === 'video' || allowed.kind === 'audio';
    let meta: Record<string, unknown> = {};
    if (MAGIC[mime]) {
      const fh = await open(absolutePath(key));
      const head = Buffer.alloc(8);
      await fh.read(head, 0, 8, 0);
      await fh.close();
      if (!MAGIC[mime](head)) throw new HttpError(415, 'UNSUPPORTED_TYPE', 'The file content does not match its type');
    } else if (allowed.kind === 'image') {
      const m = await sharp(absolutePath(key)).metadata().catch(() => null);
      if (!m?.width) throw new HttpError(415, 'UNSUPPORTED_TYPE', 'This image cannot be read');
      meta = { width: m.width, height: m.height, hasAlpha: m.hasAlpha };
    }
    const asset = await tenant(ctx, async (db) => {
      const r = await db.query(
        `insert into media_assets (id, org_id, workspace_id, filename, mime, kind, size_bytes, sha256, storage_key, license, source_url, uploaded_by, tags, origin, metadata, probe_status)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning *`,
        [assetId, ctx.orgId, ws.id, cleanFilename(file.filename), mime, allowed.kind, saved.size, saved.sha256, key, license, sourceUrl, ctx.user.id, tags, origin, JSON.stringify(meta), probed ? 'pending' : 'done'],
      );
      const run = await db.query(
        `insert into job_runs (org_id, queue, job_type, target_type, target_id, workspace_id, status) values ($1,'media','probe','media_asset',$2,$3,$4) returning id`,
        [ctx.orgId, assetId, ws.id, probed ? 'queued' : 'done'],
      );
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'media.uploaded', targetType: 'media_asset', targetId: assetId, data: { filename: cleanFilename(file.filename), size: saved.size, kind: allowed.kind }, ip: req.ip });
      return { row: r.rows[0], runId: run.rows[0].id as string };
    });
    if (!probed) return { asset: mapAsset(asset.row) };
    // Probe job is handled by the Python media service (ffprobe). The upload succeeds even if Redis is down;
    // the asset then stays "pending" and the failure is recorded on the job run.
    try {
      const job = await queue(QUEUES.media).add('probe', { orgId: ctx.orgId, assetId, runId: asset.runId, path: absolutePath(key) }, { jobId: `probe-${assetId}` });
      await withTenant(ctx.orgId, (db) => db.query('update job_runs set bull_job_id = $2 where id = $1', [asset.runId, job.id]));
    } catch (err) {
      req.log.error({ err }, 'failed to enqueue probe job');
      await withTenant(ctx.orgId, (db) => db.query("update job_runs set status = 'failed', error = $2 where id = $1", [asset.runId, 'Queue unavailable']));
    }
    return { asset: mapAsset(asset.row) };
  });

  app.get('/orgs/:orgId/workspaces/:wsId/media', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.read');
    const q = z
      .object({ kind: z.enum(['video', 'image', 'audio', 'font', 'document']).optional(), q: z.string().max(100).optional(), origin: z.string().max(20).optional(), includeArchived: z.enum(['true', 'false']).default('false') })
      .parse(req.query);
    return tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const r = await db.query(
        `select * from media_assets where workspace_id = $1 and ($2::text is null or kind = $2) and ($3 or status = 'active')
           and not ('_thumb' = any(tags)) and ($4::text is null or origin = $4)
           and ($5::text is null or filename ilike '%' || $5 || '%' or exists (select 1 from unnest(tags) t where t ilike '%' || $5 || '%') or metadata->>'prompt' ilike '%' || $5 || '%')
         order by created_at desc limit 500`,
        [ws.id, q.kind ?? null, q.includeArchived === 'true', q.origin ?? null, q.q || null],
      );
      return { assets: r.rows.map(mapAsset) };
    });
  });

  app.get('/orgs/:orgId/workspaces/:wsId/media/:assetId', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.read');
    return tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const id = parseUuid((req.params as any).assetId, 'Media');
      const r = await db.query('select * from media_assets where id = $1 and workspace_id = $2', [id, ws.id]);
      if (!r.rows[0]) throw notFound('Media');
      return { asset: mapAsset(r.rows[0]), url: signedMediaPath(ctx.orgId, id) };
    });
  });

  app.patch('/orgs/:orgId/workspaces/:wsId/media/:assetId', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.upload');
    const body = z
      .object({
        filename: z.string().trim().min(1).max(200).optional(),
        license: z.string().max(300).nullish(),
        sourceUrl: z.string().url().max(500).nullish().or(z.literal('').transform(() => null)),
        tags: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
      })
      .parse(req.body);
    return tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const id = parseUuid((req.params as any).assetId, 'Media');
      const r = await db.query(
        `update media_assets set license = case when $3 then $4 else license end, source_url = case when $5 then $6 else source_url end,
           tags = coalesce($7, tags), filename = coalesce($8, filename) where id = $1 and workspace_id = $2 returning *`,
        [id, ws.id, body.license !== undefined, body.license ?? null, body.sourceUrl !== undefined, body.sourceUrl ?? null, body.tags ?? null, body.filename ?? null],
      );
      if (!r.rows[0]) throw notFound('Media');
      return { asset: mapAsset(r.rows[0]) };
    });
  });

  // Archive instead of delete (files are kept; see SECURITY.md "never delete").
  app.post('/orgs/:orgId/workspaces/:wsId/media/:assetId/archive', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.archive');
    const { archived } = z.object({ archived: z.boolean().default(true) }).parse(req.body ?? {});
    return tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const id = parseUuid((req.params as any).assetId, 'Media');
      const r = await db.query('update media_assets set status = $3 where id = $1 and workspace_id = $2 returning id', [id, ws.id, archived ? 'archived' : 'active']);
      if (!r.rows[0]) throw notFound('Media');
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: archived ? 'media.archived' : 'media.restored', targetType: 'media_asset', targetId: id, ip: req.ip });
      return { ok: true };
    });
  });

  // Signed, short-lived file access (no session needed; signature binds org + asset + expiry).
  app.get('/media-files/:orgId/:assetId', async (req, reply) => {
    const { orgId, assetId } = req.params as any;
    const { exp, sig, w } = z.object({ exp: z.string(), sig: z.string().max(100), w: z.enum(['160', '320', '640', '1280']).optional() }).parse(req.query);
    const o = parseUuid(orgId, 'File');
    const a = parseUuid(assetId, 'File');
    if (!verifyMediaSignature(o, a, exp, sig)) throw new HttpError(403, 'BAD_SIGNATURE', 'Link expired or invalid');
    const asset = await withTenant(o, async (db) => (await db.query('select storage_key, mime, filename, kind from media_assets where id = $1', [a])).rows[0]);
    if (!asset) throw notFound('File');
    const small = w && asset.kind === 'image' ? await thumbnail(asset.storage_key, a, Number(w)).catch(() => null) : null;
    const { stream, size } = small ?? (await openRead(asset.storage_key));
    reply.header('content-type', small ? 'image/webp' : asset.mime);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('content-length', size);
    reply.header('cache-control', 'private, max-age=3600');
    reply.header('content-disposition', `inline; filename="${encodeURIComponent(asset.filename)}"`);
    return reply.send(stream);
  });
}
