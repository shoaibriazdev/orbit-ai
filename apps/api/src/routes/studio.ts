import type { FastifyInstance } from 'fastify';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { writeAudit } from '@aisos/db';
import { ACTION, checkRule, describeRule, nextRun, TRIGGER } from '@aisos/engine';
import { saveAsset } from '../lib/assets';
import { badRequest, forbidden, HttpError, notFound } from '../lib/errors';
import { absolutePath } from '../lib/storage';
import { assertCompany, getWorkspace, orgAccess, parseUuid, tenant, type OrgContext } from '../lib/tenancy';
import { baseRanges, captionsSrt, contactSheet, stillPicture, EDIT, subtract, wordHoles, ffmpeg, ffmpegAvailable, listVoices, pickMoments, probe, render, speak, speechRanges, transcribe, transcriptionAvailable, type EditSpec, type Segment } from '../lib/video';
import { mapAsset } from './media';

/**
 * Video Studio, Reels & Shorts, Voice Studio and Automation Builder.
 * Video work is heavy, so it runs one job at a time in the background; the page (or Claude) checks the job.
 */

type Work = (job: { progress: (p: number, stage?: string) => void }) => Promise<unknown>;
const live = new Set<string>();
const waiting: (() => Promise<void>)[] = [];
let running = false;

async function pump() {
  if (running) return;
  running = true;
  while (waiting.length) await waiting.shift()!().catch(() => undefined);
  running = false;
}

async function startJob(ctx: OrgContext, workspaceId: string, type: string, payload: unknown, work: Work): Promise<string> {
  if (waiting.length >= 10) throw new HttpError(429, 'BUSY', 'Ten video jobs are already waiting. Try again when they finish.');
  const id = await tenant(ctx, async (db) => (await db.query(
    `insert into job_runs (org_id, queue, job_type, status, workspace_id, created_by, payload, stage) values ($1,'studio',$2,'queued',$3,$4,$5,'Waiting') returning id`,
    [ctx.orgId, type, workspaceId, ctx.user.id, JSON.stringify(payload)])).rows[0].id as string);
  live.add(id);
  let last = 0;
  const set = (fields: Record<string, unknown>) => tenant(ctx, (db) => db.query(
    `update job_runs set status = coalesce($2, status), progress = coalesce($3, progress), stage = coalesce($4, stage), result = coalesce($5, result), error = $6,
       started_at = case when $2 = 'running' then now() else started_at end, finished_at = case when $2 in ('done', 'failed') then now() else finished_at end, attempts = attempts + case when $2 = 'running' then 1 else 0 end
     where id = $1`, [id, fields.status ?? null, fields.progress ?? null, fields.stage ?? null, fields.result ? JSON.stringify(fields.result) : null, fields.error ?? null])).catch(() => undefined);
  waiting.push(async () => {
    await set({ status: 'running', stage: 'Starting', progress: 1 });
    try {
      const result = await work({
        progress: (p, stage) => {
          const pct = Math.max(1, Math.min(99, Math.round(p * 100)));
          if (stage || pct - last >= 3) { last = pct; void set({ progress: pct, stage }); }
        },
      });
      await set({ status: 'done', progress: 100, stage: 'Done', result });
    } catch (err) {
      await set({ status: 'failed', stage: 'Failed', error: (err as Error).message.slice(0, 500) });
    } finally {
      live.delete(id);
    }
  });
  void pump();
  return id;
}

const mapJob = (j: any) => ({
  id: j.id, type: j.job_type, workspaceId: j.workspace_id, createdAt: j.created_at, finishedAt: j.finished_at, progress: j.progress, stage: j.stage, error: j.error, result: j.result,
  // A job that is not in this process was cut off by a restart
  status: ['queued', 'running'].includes(j.status) && !live.has(j.id) ? 'failed' : j.status,
  ...(['queued', 'running'].includes(j.status) && !live.has(j.id) ? { error: 'Orbit restarted before this finished. Start it again.' } : {}),
});

async function loadAsset(ctx: OrgContext, workspaceId: string, id: string, kinds: string[]) {
  const a = await tenant(ctx, async (db) => (await db.query("select * from media_assets where id = $1 and workspace_id = $2 and status = 'active'", [parseUuid(id, 'File'), workspaceId])).rows[0]);
  if (!a) throw notFound('File');
  if (!kinds.includes(a.kind)) throw badRequest(`Choose a ${kinds.join(' or ')} file`);
  return a;
}

const base = '/orgs/:orgId/workspaces/:wsId';

export async function studioRoutes(app: FastifyInstance) {
  app.get('/orgs/:orgId/studio/status', async (req) => {
    await orgAccess(req, (req.params as any).orgId, 'media.read');
    const [video, speech, voices] = await Promise.all([ffmpegAvailable(), transcriptionAvailable(), listVoices()]);
    return { video, speechToText: speech, voices };
  });

  app.get('/orgs/:orgId/studio/jobs', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.read');
    const { workspaceId } = z.object({ workspaceId: z.string().uuid().optional() }).parse(req.query);
    if (workspaceId) assertCompany(ctx, workspaceId);
    const rows = await tenant(ctx, async (db) => (await db.query(
      "select * from job_runs where queue = 'studio' and ($1::uuid is null or workspace_id = $1) and ($2::uuid[] is null or workspace_id = any($2)) order by created_at desc limit 30", [workspaceId ?? null, ctx.workspaceIds])).rows);
    return { jobs: rows.map(mapJob) };
  });

  app.get('/orgs/:orgId/studio/jobs/:id', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.read');
    const j = await tenant(ctx, async (db) => (await db.query("select * from job_runs where id = $1 and queue = 'studio'", [parseUuid((req.params as any).id, 'Job')])).rows[0]);
    if (!j || (ctx.workspaceIds && !ctx.workspaceIds.includes(j.workspace_id))) throw notFound('Job');
    return { job: mapJob(j) };
  });

  /** Edits one video and saves the result as a new file. The original is never changed. */
  const runEdit = async (ctx: OrgContext, wsId: string, src: any, spec: EditSpec, progress: (p: number, s?: string) => void, ip: string, label: string) => {
    const dir = await mkdtemp(join(tmpdir(), 'orbit-studio-'));
    try {
      const path = absolutePath(src.storage_key);
      const info = await probe(path);
      if (!info.hasVideo || !info.duration) throw badRequest('This file has no video picture');
      let keep = baseRanges(spec, info.duration);
      if (keep.reduce((t, [a, b]) => t + b - a, 0) < 0.5) throw badRequest('The part to keep is too short');
      if (spec.cutSilences && info.hasAudio) {
        progress(0.03, 'Finding pauses');
        const spoken: [number, number][] = [];
        for (const [a, b] of keep) spoken.push(...await speechRanges(path, a, b));
        keep = spoken;
      }
      let segments: Segment[] | undefined;
      const needWords = info.hasAudio && (spec.removeWords || (spec.captions && !spec.captions.lines?.length));
      if (needWords) {
        progress(0.06, 'Listening to the speech');
        segments = (await transcribe(path, spec.captions ? spec.captions.language : spec.removeWords?.language)).segments;
      }
      if (spec.removeWords && segments) {
        keep = subtract(keep, wordHoles(segments, spec.removeWords.words, spec.removeWords.fillers));
        if (!keep.length) throw badRequest('Nothing is left after cutting those words');
      }
      let srt: string | undefined;
      if (spec.captions) {
        const lines = spec.captions.lines?.length ? spec.captions.lines.map((l) => ({ start: l.start, end: l.end, text: l.text, words: [] })) : segments;
        if (lines) srt = captionsSrt(lines, keep, spec.speed) || undefined;
      }
      const extra = async (id: string | undefined, kinds: string[]) => (id ? absolutePath((await loadAsset(ctx, wsId, id, kinds)).storage_key) : undefined);
      progress(0.1, 'Making the video');
      const out = await render({
        dir, source: path, info, spec, keep, srt,
        music: await extra(spec.music?.mediaId, ['audio', 'video']), voiceover: await extra(spec.voiceover?.mediaId, ['audio', 'video']), logo: await extra(spec.logo?.mediaId, ['image']),
        onProgress: (p) => progress(0.1 + p * 0.85),
      });
      progress(0.97, 'Saving');
      const name = (spec.name || `${src.filename.replace(/\.[^.]+$/, '')} (${label})`).slice(0, 150);
      const video = await saveAsset(ctx, wsId, { data: await readFile(out.file), filename: `${name}.mp4`, mime: 'video/mp4', kind: 'video', origin: 'edit', license: src.license ?? 'Own content', tags: ['studio'],
        metadata: { width: out.width, height: out.height, durationSec: Number(out.duration.toFixed(2)), editedFrom: src.id, edit: { ...spec, name: undefined } } }, ip);
      const captions = srt ? await saveAsset(ctx, wsId, { data: Buffer.from(srt, 'utf8'), filename: `${name}.srt`, mime: 'application/x-subrip', kind: 'document', origin: 'edit', license: src.license ?? 'Own content', tags: ['captions'], metadata: { forMedia: video.id } }, ip) : null;
      return { video: mapAsset(video), captions: captions ? mapAsset(captions) : null, seconds: Number(out.duration.toFixed(1)), transcript: segments?.map((s) => s.text).join(' ').slice(0, 4000) };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };

  app.post(`${base}/video/edit`, { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.upload');
    const wsId = (req.params as any).wsId;
    const b = EDIT.extend({ mediaId: z.string().uuid() }).parse(req.body);
    const src = await loadAsset(ctx, wsId, b.mediaId, ['video']);
    const jobId = await startJob(ctx, wsId, 'video.edit', b, ({ progress }) => runEdit(ctx, wsId, src, b, progress, req.ip, 'edited'));
    return { jobId };
  });

  /** A quick look at a video: its size and length, and labelled stills in one picture, so the assistant can see it. */
  app.post(`${base}/video/look`, { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.read');
    const wsId = (req.params as any).wsId;
    const b = z.object({ mediaId: z.string().uuid(), start: z.number().min(0).optional(), end: z.number().positive().optional(), pictures: z.number().int().min(2).max(24).default(12) }).parse(req.body);
    const src = await loadAsset(ctx, wsId, b.mediaId, ['video']);
    const path = absolutePath(src.storage_key);
    const info = await probe(path);
    if (!info.hasVideo || !info.duration) throw badRequest('This file has no video picture');
    const from = Math.min(b.start ?? 0, info.duration - 0.2), to = Math.min(b.end ?? info.duration, info.duration);
    const step = (to - from) / b.pictures;
    const times = Array.from({ length: b.pictures }, (_, i) => Number(Math.min(to - 0.05, from + step * (i + 0.5)).toFixed(2)));
    const dir = await mkdtemp(join(tmpdir(), 'orbit-look-'));
    try {
      const sheet = await contactSheet(dir, path, times);
      return { file: src.filename, duration: Number(info.duration.toFixed(2)), width: info.width, height: info.height, hasSound: info.hasAudio, times, sheet: sheet.toString('base64') };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  app.post(`${base}/image/look`, { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.read');
    const b = z.object({ mediaId: z.string().uuid() }).parse(req.body);
    const src = await loadAsset(ctx, (req.params as any).wsId, b.mediaId, ['image']);
    const dir = await mkdtemp(join(tmpdir(), 'orbit-look-'));
    try {
      const picture = await stillPicture(dir, absolutePath(src.storage_key));
      return { file: src.filename, width: src.width ?? null, height: src.height ?? null, picture: picture.toString('base64') };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  app.post(`${base}/video/transcribe`, { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.upload');
    const wsId = (req.params as any).wsId;
    const b = z.object({ mediaId: z.string().uuid(), language: z.string().max(8).optional() }).parse(req.body);
    const src = await loadAsset(ctx, wsId, b.mediaId, ['video', 'audio']);
    const jobId = await startJob(ctx, wsId, 'video.transcribe', b, async ({ progress }) => {
      progress(0.1, 'Listening');
      const t = await transcribe(absolutePath(src.storage_key), b.language);
      const srt = captionsSrt(t.segments, [[0, 1e9]]);
      const file = srt ? await saveAsset(ctx, wsId, { data: Buffer.from(srt, 'utf8'), filename: `${src.filename.replace(/\.[^.]+$/, '')}.srt`, mime: 'application/x-subrip', kind: 'document', origin: 'edit', tags: ['captions'], metadata: { forMedia: src.id } }, req.ip) : null;
      return { language: t.language, text: t.segments.map((s) => s.text).join(' '), segments: t.segments.map(({ start, end, text }) => ({ start, end, text })), captions: file ? mapAsset(file) : null };
    });
    return { jobId };
  });

  /** Short vertical clips from a long video: the given moments, or the liveliest whole sentences. */
  app.post(`${base}/video/shorts`, { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.upload');
    const wsId = (req.params as any).wsId;
    const b = z.object({
      mediaId: z.string().uuid(), count: z.number().int().min(1).max(5).default(3), seconds: z.number().int().min(10).max(90).default(30),
      clips: z.array(z.object({ start: z.number().min(0), end: z.number().positive(), title: z.string().trim().max(120).optional() })).max(5).optional(),
      captions: z.boolean().default(true), language: z.string().max(8).optional(), frame: z.enum(['9:16', '1:1', '4:5']).default('9:16'), fit: z.enum(['crop', 'blur']).default('blur'),
      cutSilences: z.boolean().default(true), logoId: z.string().uuid().optional(),
    }).parse(req.body);
    const src = await loadAsset(ctx, wsId, b.mediaId, ['video']);
    const jobId = await startJob(ctx, wsId, 'video.shorts', b, async ({ progress }) => {
      const path = absolutePath(src.storage_key);
      const info = await probe(path);
      let clips = b.clips?.filter((c) => c.end > c.start + 3);
      if (!clips?.length) {
        progress(0.03, 'Finding the best moments');
        const t = await transcribe(path, b.language);
        clips = pickMoments(t.segments, b.count, Math.min(b.seconds * 0.6, b.seconds), b.seconds * 1.4, info.duration).map((m) => ({ start: m.start, end: m.end, title: undefined }));
        if (!clips.length) throw badRequest('No clear spoken moments were found. Choose the clip times yourself.');
      }
      const made = [];
      for (const [i, c] of clips.entries()) {
        const spec = EDIT.parse({ trim: { start: c.start, end: c.end }, cutSilences: b.cutSilences, captions: b.captions ? { language: b.language, position: 'middle', size: 'large' } : false, frame: b.frame, fit: b.fit, fade: true,
          title: c.title ? { text: c.title, seconds: 3 } : undefined, logo: b.logoId ? { mediaId: b.logoId } : undefined, name: `${src.filename.replace(/\.[^.]+$/, '')} short ${i + 1}` });
        const r = await runEdit(ctx, wsId, src, spec, (p, s) => progress((i + p) / clips!.length, s ? `Clip ${i + 1} of ${clips!.length}: ${s}` : undefined), req.ip, `short ${i + 1}`);
        made.push({ ...r, start: c.start, end: c.end });
      }
      return { clips: made };
    });
    return { jobId };
  });

  // ---------- Voice Studio ----------
  app.get('/orgs/:orgId/voice/voices', async (req) => {
    await orgAccess(req, (req.params as any).orgId, 'media.read');
    return { voices: await listVoices(), cloning: false };
  });

  app.post(`${base}/voice`, { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'media.upload');
    const wsId = (req.params as any).wsId;
    const b = z.object({ text: z.string().trim().min(1).max(5000), voice: z.string().max(100).default(''), speed: z.number().int().min(-5).max(5).default(0), name: z.string().trim().max(120).optional() }).parse(req.body);
    const voices = await listVoices();
    if (!voices.length) throw new HttpError(503, 'NO_VOICE', 'No computer voice is installed on this machine.');
    if (b.voice && !voices.some((v) => v.id === b.voice)) throw badRequest('That voice is not installed on this computer');
    await tenant(ctx, (db) => getWorkspace(db, wsId));
    const jobId = await startJob(ctx, wsId, 'voice', { ...b, text: b.text.slice(0, 200) }, async ({ progress }) => {
      const dir = await mkdtemp(join(tmpdir(), 'orbit-voice-'));
      try {
        progress(0.2, 'Reading the text aloud');
        await speak(dir, b.text, b.voice || voices[0].id, b.speed);
        progress(0.7, 'Saving');
        const info = await probe(join(dir, 'voice.wav'));
        await ffmpeg(dir, ['-i', 'voice.wav', '-af', 'loudnorm=I=-16:TP=-1.5,aresample=48000', '-c:a', 'aac', '-b:a', '128k', 'voice.m4a'], info.duration);
        const name = b.name || `Voiceover: ${b.text.slice(0, 40)}`;
        const a = await saveAsset(ctx, wsId, { data: await readFile(join(dir, 'voice.m4a')), filename: `${name}.m4a`, mime: 'audio/mp4', kind: 'audio', origin: 'ai', license: 'Own voiceover (computer voice)', tags: ['voiceover'],
          metadata: { durationSec: Number(info.duration.toFixed(2)), voice: b.voice || voices[0].id, text: b.text.slice(0, 2000) } }, req.ip);
        return { audio: mapAsset(a), seconds: Number(info.duration.toFixed(1)) };
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
    return { jobId };
  });

  // ---------- Automation Builder ----------
  const mapRule = (r: any) => {
    const t = TRIGGER.safeParse(r.trigger), a = ACTION.safeParse(r.action);
    return {
      id: r.id, workspaceId: r.workspace_id, name: r.name, trigger: r.trigger, action: r.action, enabled: r.enabled, status: r.status, nextRunAt: r.next_run_at, lastRunAt: r.last_run_at,
      lastResult: r.last_result, lastError: r.last_error, runCount: r.run_count, createdAt: r.created_at, summary: t.success && a.success ? describeRule(t.data, a.data) : 'This rule cannot be read',
    };
  };
  const RULE = z.object({ name: z.string().trim().min(1).max(120), trigger: TRIGGER, action: ACTION, enabled: z.boolean().default(true) });

  app.get(`${base}/automations`, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.read');
    const wsId = assertCompany(ctx, (req.params as any).wsId);
    const rows = await tenant(ctx, async (db) => (await db.query("select * from automations where workspace_id = $1 and status = 'active' order by created_at desc", [wsId])).rows);
    return { automations: rows.map(mapRule) };
  });

  app.post(`${base}/automations`, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    const wsId = assertCompany(ctx, (req.params as any).wsId);
    const b = RULE.parse(req.body);
    const problem = checkRule(b.trigger, b.action);
    if (problem) throw badRequest(problem);
    if (b.action.type === 'draft_posts' && !ctx.can('ai.use')) throw forbidden();
    return tenant(ctx, async (db) => {
      await getWorkspace(db, wsId);
      const r = (await db.query(
        'insert into automations (org_id, workspace_id, name, trigger, action, enabled, next_run_at, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning *',
        [ctx.orgId, wsId, b.name, JSON.stringify(b.trigger), JSON.stringify(b.action), b.enabled, nextRun(b.trigger), ctx.user.id])).rows[0];
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'automation.created', targetType: 'automation', targetId: r.id, data: { trigger: b.trigger.type, action: b.action.type }, ip: req.ip });
      return { automation: mapRule(r) };
    });
  });

  app.patch('/orgs/:orgId/automations/:id', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    const b = RULE.partial().extend({ archived: z.boolean().optional() }).parse(req.body);
    return tenant(ctx, async (db) => {
      const cur = (await db.query('select * from automations where id = $1', [parseUuid((req.params as any).id, 'Rule')])).rows[0];
      if (!cur || (ctx.workspaceIds && !ctx.workspaceIds.includes(cur.workspace_id))) throw notFound('Rule');
      const trigger = b.trigger ?? TRIGGER.parse(cur.trigger);
      const action = b.action ?? ACTION.parse(cur.action);
      const problem = checkRule(trigger, action);
      if (problem) throw badRequest(problem);
      if (action.type === 'draft_posts' && !ctx.can('ai.use')) throw forbidden();
      const turnedOn = b.enabled === true && !cur.enabled;
      const r = (await db.query(
        `update automations set name = coalesce($2, name), trigger = $3, action = $4, enabled = coalesce($5, enabled), status = case when $6::boolean is null then status when $6 then 'archived' else 'active' end,
           next_run_at = case when $7 then $8 else next_run_at end, cursor_at = case when $9 then now() else cursor_at end, updated_at = now() where id = $1 returning *`,
        [cur.id, b.name ?? null, JSON.stringify(trigger), JSON.stringify(action), b.enabled ?? null, b.archived ?? null, !!b.trigger || turnedOn, nextRun(trigger), turnedOn])).rows[0];
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: b.archived ? 'automation.archived' : 'automation.updated', targetType: 'automation', targetId: cur.id, ip: req.ip });
      return { automation: mapRule(r) };
    });
  });

  /** Runs a rule now, once, so a person can see what it does. */
  app.post('/orgs/:orgId/automations/:id/run', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'content.write');
    const id = parseUuid((req.params as any).id, 'Rule');
    await tenant(ctx, async (db) => {
      const cur = (await db.query("select workspace_id from automations where id = $1 and status = 'active'", [id])).rows[0];
      if (!cur || (ctx.workspaceIds && !ctx.workspaceIds.includes(cur.workspace_id))) throw notFound('Rule');
      await db.query('update automations set next_run_at = now() where id = $1', [id]);
    });
    return { ok: true, note: 'The rule runs within a minute.' };
  });
}
