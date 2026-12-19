import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { z } from 'zod';
import { assertUrlAllowed } from '@aisos/core';
import { runImage } from '@aisos/engine';
import { saveAsset } from '../lib/assets';
import { badRequest, HttpError, notFound } from '../lib/errors';
import { absolutePath } from '../lib/storage';
import { getWorkspace, orgAccess, parseUuid, tenant } from '../lib/tenancy';
import { aiError } from './ai';
import { mapAsset } from './media';

const PIXELS = { limitInputPixels: 80_000_000 };
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const STYLES: Record<string, string> = {
  photo: 'Realistic editorial photograph, natural light, shallow depth of field.',
  illustration: 'Clean flat vector illustration with simple shapes.',
  render: 'Soft 3D render with matte materials and studio light.',
  minimal: 'Minimal composition with one subject and generous empty space.',
  none: '',
};
const OPENVERSE = 'https://api.openverse.org/v1/images';
const AGENT = 'social-media-dashboard/1.0';

/** Plain-background removal: clears pixels connected to the border that match the border colour. */
async function cutPlainBackground(file: string | Buffer, tolerance: number): Promise<Buffer> {
  const { data, info } = await sharp(file, PIXELS).rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const corner = [0, w - 1, (h - 1) * w, h * w - 1].map((p) => [data[p * 4], data[p * 4 + 1], data[p * 4 + 2]]);
  const bg = [0, 1, 2].map((k) => corner.map((c) => c[k]).sort((a, b) => a - b)[1]);
  const dist = (p: number) => Math.hypot(data[p * 4] - bg[0], data[p * 4 + 1] - bg[1], data[p * 4 + 2] - bg[2]);
  const t = tolerance * 2.2, soft = t * 1.6;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (p: number) => { if (!seen[p] && dist(p) < soft) { seen[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  let cleared = 0;
  while (stack.length) {
    const p = stack.pop()!;
    const d = dist(p);
    data[p * 4 + 3] = d <= t ? 0 : Math.round((data[p * 4 + 3] * (d - t)) / (soft - t));
    cleared++;
    if (d > t) continue; // soft edge: fade, but do not cross it
    const x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < w * (h - 1)) push(p + w);
  }
  if (cleared < w * h * 0.02) throw badRequest('This picture has no plain background. This tool only removes one solid colour around the subject.', 'NO_PLAIN_BACKGROUND');
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

export async function imageRoutes(app: FastifyInstance) {
  const base = '/orgs/:orgId/workspaces/:wsId';

  app.post(`${base}/images/generate`, { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.upload');
    const b = z.object({
      prompt: z.string().trim().min(3).max(2000), width: z.number().int().min(256).max(2048).default(1080), height: z.number().int().min(256).max(2048).default(1350),
      style: z.enum(['photo', 'illustration', 'render', 'minimal', 'none']).default('photo'), avoid: z.string().trim().max(300).optional(), useBrandColors: z.boolean().default(false),
      seed: z.number().int().min(0).max(2_000_000_000).optional(), transparent: z.boolean().default(false), providerId: z.string().uuid().optional(),
    }).parse(req.body);
    const { ws, colors } = await tenant(ctx, async (db) => {
      const w = await getWorkspace(db, (req.params as any).wsId);
      return { ws: w, colors: ((await db.query('select colors from brand_profiles where workspace_id = $1', [w.id])).rows[0]?.colors ?? []) as { hex: string }[] };
    });
    const prompt = [
      b.prompt, STYLES[b.style], b.useBrandColors && colors.length ? `Colour accents: ${colors.slice(0, 3).map((c) => c.hex).join(', ')}.` : '',
      'No text, letters, logos or watermarks.', b.avoid ? `Avoid: ${b.avoid}.` : '', ws.content_policy === 'healthcare' ? 'No identifiable patients.' : '', ws.content_policy === 'news' ? 'Do not depict real, recognisable people or staged news events.' : '',
    ].filter(Boolean).join(' ');
    const r = await runImage({ orgId: ctx.orgId, workspaceId: ws.id, actorId: ctx.user.id, purpose: 'image', providerId: b.providerId }, { prompt, width: b.width, height: b.height, seed: b.seed, transparent: b.transparent }).catch(aiError);
    const m = await sharp(r.data, PIXELS).metadata().catch(() => null);
    if (!m?.width) throw new HttpError(502, 'AI_FAILED', 'The provider returned a picture that cannot be read');
    const asset = await saveAsset(ctx, ws.id, {
      data: r.data, filename: `${b.prompt.slice(0, 60)}.${EXT[r.mime]}`, mime: r.mime, kind: 'image', origin: 'ai', license: `AI generated with ${r.model} (${r.provider})`, tags: ['ai'],
      metadata: { width: m.width, height: m.height, prompt: b.prompt, style: b.style, model: r.model, provider: r.provider, seed: b.seed ?? null },
    }, req.ip);
    return { asset: mapAsset(asset), provider: r.provider, model: r.model, costUsd: r.costUsd };
  });

  // Every edit makes a new file; the original is never changed.
  app.post(`${base}/images/:id/edit`, { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.upload');
    const b = z.object({
      crop: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0.02).max(1), h: z.number().min(0.02).max(1) }).optional(),
      rotate: z.number().min(-360).max(360).optional(), flip: z.boolean().optional(),
      resize: z.object({ width: z.number().int().min(16).max(4096), height: z.number().int().min(16).max(4096), fit: z.enum(['cover', 'contain', 'inside']).default('cover') }).optional(),
      brightness: z.number().min(0.2).max(2).optional(), saturation: z.number().min(0).max(2).optional(), contrast: z.number().min(0.5).max(1.8).optional(), blur: z.number().min(0.3).max(40).optional(), sharpen: z.boolean().optional(), grayscale: z.boolean().optional(),
      removeBackground: z.object({ tolerance: z.number().min(1).max(80).default(18) }).optional(), format: z.enum(['png', 'jpg', 'webp']).default('png'),
    }).parse(req.body);
    const src = await tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const r = (await db.query("select * from media_assets where id = $1 and workspace_id = $2 and kind = 'image'", [parseUuid((req.params as any).id, 'Image'), ws.id])).rows[0];
      if (!r) throw notFound('Image');
      return r;
    });
    let buf = b.removeBackground ? await cutPlainBackground(absolutePath(src.storage_key), b.removeBackground.tolerance) : await sharp(absolutePath(src.storage_key), PIXELS).rotate().toBuffer();
    if (b.rotate) buf = await sharp(buf, PIXELS).rotate(b.rotate, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    if (b.flip) buf = await sharp(buf, PIXELS).flop().toBuffer();
    if (b.crop) {
      const m = await sharp(buf, PIXELS).metadata();
      const left = Math.round(b.crop.x * m.width!), top = Math.round(b.crop.y * m.height!);
      buf = await sharp(buf, PIXELS).extract({ left, top, width: Math.max(1, Math.min(m.width! - left, Math.round(b.crop.w * m.width!))), height: Math.max(1, Math.min(m.height! - top, Math.round(b.crop.h * m.height!))) }).toBuffer();
    }
    let img = sharp(buf, PIXELS);
    if (b.resize) img = img.resize({ ...b.resize, background: { r: 255, g: 255, b: 255, alpha: b.format === 'jpg' ? 1 : 0 } });
    if (b.brightness || b.saturation !== undefined) img = img.modulate({ brightness: b.brightness ?? 1, saturation: b.saturation ?? 1 });
    if (b.contrast) img = img.linear(b.contrast, 128 * (1 - b.contrast));
    if (b.grayscale) img = img.grayscale();
    if (b.blur) img = img.blur(b.blur);
    if (b.sharpen) img = img.sharpen();
    const out = b.format === 'jpg' ? img.flatten({ background: '#ffffff' }).jpeg({ quality: 90 }) : b.format === 'webp' ? img.webp({ quality: 90 }) : img.png();
    const { data, info } = await out.toBuffer({ resolveWithObject: true });
    const mime = b.format === 'jpg' ? 'image/jpeg' : `image/${b.format}`;
    const asset = await saveAsset(ctx, src.workspace_id, {
      data, filename: `${src.filename.replace(/\.[^.]+$/, '')} edited.${b.format}`, mime, kind: 'image', origin: 'edit', license: src.license, sourceUrl: src.source_url, tags: src.tags.filter((t: string) => !t.startsWith('_')),
      metadata: { width: info.width, height: info.height, editedFrom: src.id },
    }, req.ip);
    return { asset: mapAsset(asset) };
  });

  // ---------- Free stock pictures (Openverse, openly licensed, no key needed) ----------
  app.get(`${base}/stock`, { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    await orgAccess(req, (req.params as any).orgId, 'media.upload');
    const q = z.object({ q: z.string().trim().min(2).max(100), page: z.coerce.number().int().min(1).max(10).default(1) }).parse(req.query);
    // Only licences that allow commercial use and changes.
    const res = await fetch(`${OPENVERSE}/?${new URLSearchParams({ q: q.q, page: String(q.page), page_size: '20', license_type: 'commercial,modification', mature: 'false' })}`, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (!res?.ok) throw new HttpError(502, 'STOCK_DOWN', res?.status === 429 ? 'The free picture search limit is used up. Try again later.' : 'The free picture search did not answer. Try again later.');
    const j = (await res.json()) as any;
    return { results: (j.results ?? []).map((r: any) => ({ id: r.id, title: r.title, creator: r.creator, license: `${String(r.license).toUpperCase()} ${r.license_version ?? ''}`.trim(), thumb: r.thumbnail, width: r.width, height: r.height, page: r.foreign_landing_url })), pages: j.page_count ?? 1 };
  });

  app.post(`${base}/stock/import`, { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.upload');
    const { id } = z.object({ id: z.string().uuid() }).parse(req.body);
    const ws = await tenant(ctx, (db) => getWorkspace(db, (req.params as any).wsId));
    const info = (await fetch(`${OPENVERSE}/${id}/`, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(20_000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as any;
    if (!info?.url) throw new HttpError(502, 'STOCK_DOWN', 'The picture details could not be loaded');
    const data = await download(info.url, 25 * 1024 * 1024);
    const m = await sharp(data, PIXELS).metadata().catch(() => null);
    const mime = m?.format ? { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[m.format as string] : undefined;
    if (!m?.width || !mime) throw badRequest('This picture format is not supported');
    const asset = await saveAsset(ctx, ws.id, {
      data, mime, kind: 'image', origin: 'stock', filename: `${info.title || 'Stock picture'}.${EXT[mime]}`, license: (info.attribution ?? `${info.license} by ${info.creator}`).slice(0, 300), sourceUrl: info.foreign_landing_url, tags: ['stock'],
      metadata: { width: m.width, height: m.height, creator: info.creator, licenseCode: info.license, licenseUrl: info.license_url },
    }, req.ip);
    return { asset: mapAsset(asset) };
  });
}

/** Download from the open web: every redirect is checked again, and the size is limited while reading. */
export async function download(start: string, max: number): Promise<Buffer> {
  let url = start;
  for (let hop = 0; hop < 5; hop++) {
    await assertUrlAllowed(url, { allowPrivate: false }).catch(() => { throw badRequest('This address is not allowed'); });
    const res = await fetch(url, { redirect: 'manual', headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(45_000) }).catch(() => null);
    if (!res) break;
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { url = new URL(res.headers.get('location')!, url).toString(); continue; }
    if (!res.ok || !res.body) break;
    const chunks: Buffer[] = [];
    let n = 0;
    for await (const c of res.body as any) { n += c.length; if (n > max) throw new HttpError(413, 'TOO_LARGE', 'This picture is too large'); chunks.push(Buffer.from(c)); }
    return Buffer.concat(chunks);
  }
  throw new HttpError(502, 'DOWNLOAD_FAILED', 'The picture could not be downloaded');
}
