// Integration tests for campaigns, posts, approvals, designs, images and roles.
// Real app, PostgreSQL and Valkey. The AI provider is a LOCAL STUB: it proves our handling, not a real provider.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closePool } from '@aisos/db';
import { campaignJob, duePostsScan } from '../../worker/src/jobs';
import { adminDb, Client, makeApp, multipart } from './helpers';

let app: FastifyInstance, owner: Client, org = '', wsA = '', wsB = '', stub: Server, url = '', png: Buffer;
let mode: 'ok' | 'limit' | 'payment' | 'badjson' = 'ok';
let calls: any[] = [];
let provider = '';
const posts = () => `/orgs/${org}/posts`;

function answer(prompt: string): unknown {
  if (/^Plan (\d+)/.test(prompt)) {
    const n = Number(prompt.match(/^Plan (\d+)/)![1]);
    return { name: 'Denials week', strategy: 'Teach one fix a day.', pillars: ['Denials'], items: Array.from({ length: n }, (_, i) => ({ topic: `Topic ${i + 1} of batch ${calls.length}`, angle: 'a useful angle', type: i === 1 ? 'carousel' : 'post' })) };
  }
  if (/^Write (\d+) finished/.test(prompt)) {
    const n = Number(prompt.match(/^Write (\d+)/)![1]);
    return { posts: Array.from({ length: n }, (_, i) => ({ n: i + 1, title: `Post ${calls.length}-${i}`, hook: 'Stop losing claims', caption: `Check eligibility before every visit. Number ${calls.length}${i}`, cta: 'Talk to our team', hashtags: ['billing', '#Medical Billing'], imagePrompt: 'a tidy desk' })) };
  }
  if (/carousel about/.test(prompt)) return { title: '5 reasons claims get denied', slides: [{ title: 'Why claims get denied', body: 'A short guide', icon: 'file-x-2' }, { title: 'Missing eligibility', body: 'Check first', icon: 'nope' }, { title: 'Checklist', items: ['One', 'Two', 'Three'] }, { title: 'Talk to us' }], caption: 'Swipe', hashtags: ['billing'] };
  if (/extra material/.test(prompt)) return { videoScript: 'Scene 1', voiceScript: 'Hello', blogIdeas: ['Idea'] };
  return { value: 'A better line' };
}

beforeAll(async () => {
  app = await makeApp();
  png = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#ffffff' } }).composite([{ input: { create: { width: 24, height: 24, channels: 3, background: '#cc2200' } }, left: 20, top: 20 }]).png().toBuffer();
  stub = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/models') return res.end('{"data":[{"id":"free-model"}]}');
      if (req.url?.startsWith('/image/') || req.url === '/v1/images/generations') return res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }));
      const b = JSON.parse(raw);
      calls.push(b);
      if (mode === 'limit') { res.statusCode = 429; res.setHeader('retry-after', '3600'); return res.end('{"error":{"message":"rate limit"}}'); }
      if (mode === 'payment') { res.statusCode = 402; return res.end('{"error":{"message":"add credit"}}'); }
      const content = mode === 'badjson' ? 'Sure! Here you go: {broken' : '```json\n' + JSON.stringify(answer(b.messages.at(-1).content)) + '\n```';
      res.end(JSON.stringify({ model: b.model, choices: [{ message: { content } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }));
    });
  });
  await new Promise<void>((r) => stub.listen(0, '127.0.0.1', () => r()));
  url = `http://127.0.0.1:${(stub.address() as AddressInfo).port}/v1`;
  owner = new Client(app);
  // The first test file may already have created the platform owner; a second organisation keeps this file independent.
  const admin = await adminDb();
  const { hashPassword } = await import('@aisos/core');
  await admin.query('insert into users (email, name, password_hash) values ($1,$2,$3) on conflict do nothing', ['content-owner@example.com', 'Content Owner', await hashPassword('Test-only-pass-77')]);
  await admin.end();
  await owner.post('/auth/login', { email: 'content-owner@example.com', password: 'Test-only-pass-77' });
  org = (await owner.post('/orgs', { name: 'Content org' })).json().org.id;
  wsA = (await owner.post(`/orgs/${org}/workspaces`, { name: 'Clinic Billing', timezone: 'America/Chicago', contentPolicy: 'healthcare' })).json().workspace.id;
  wsB = (await owner.post(`/orgs/${org}/workspaces`, { name: 'News Desk', timezone: 'Asia/Karachi', contentPolicy: 'news' })).json().workspace.id;
  await owner.post(`/orgs/${org}/workspaces/${wsA}/kb`, { kind: 'fact', title: 'Founded', content: 'Founded in 2016. Serves 40 clients.', verified: true });
  await owner.post(`/orgs/${org}/workspaces/${wsB}/kb`, { kind: 'fact', title: 'Secret of B', content: 'BLUEFIN desk code', verified: true });
});
afterAll(async () => { await app.close(); await closePool(); await new Promise<void>((r) => stub.close(() => r())); });

describe('AI routing', () => {
  it('free mode refuses paid providers and says why', async () => {
    const paid = await owner.post(`/orgs/${org}/ai/providers`, { kind: 'openai_compatible', label: 'Paid one', baseUrl: url, defaultModel: 'paid-model' });
    const r = await owner.post(`/orgs/${org}/ai/complete`, { prompt: 'hello' });
    expect(r.statusCode).toBe(402);
    expect(r.json().error.code).toBe('NEEDS_PAYMENT');
    expect(calls).toHaveLength(0);
    await owner.patch(`/orgs/${org}/ai/providers/${paid.json().provider.id}`, { archived: true });
  });
  it('uses a free provider, keeps the model list and follows the per-task choice', async () => {
    const p = await owner.post(`/orgs/${org}/ai/providers`, { kind: 'openai_compatible', label: 'Free one', baseUrl: url, apiKey: 'k-secret-abcdef', defaultModel: 'free-model', tier: 'free_quota' });
    provider = p.json().provider.id;
    expect((await owner.post(`/orgs/${org}/ai/providers/${provider}/test`)).json().models).toEqual(['free-model']);
    await owner.patch(`/orgs/${org}/ai/settings`, { route: { task: 'assistant', providerId: provider, model: 'special-model' } });
    const r = await owner.post(`/orgs/${org}/ai/complete`, { prompt: 'hello' });
    expect(r.json().model).toBe('special-model');
  });
  it('never sends private patient data to an outside provider', async () => {
    const n = calls.length;
    const r = await owner.post(`/orgs/${org}/ai/complete`, { prompt: 'Write to Patient: John Smith, DOB 01/02/1980' });
    expect(r.statusCode).toBe(422);
    expect(r.json().error.code).toBe('PRIVATE_DATA');
    expect(calls).toHaveLength(n);
  });
  it('will not send a saved key to a new server address', async () => {
    const r = await owner.patch(`/orgs/${org}/ai/providers/${provider}`, { baseUrl: 'http://127.0.0.1:9/v1' });
    expect(r.statusCode).toBe(400);
  });
  it('remembers a used-up limit instead of calling again', async () => {
    mode = 'limit';
    const r = await owner.post(`/orgs/${org}/ai/complete`, { prompt: 'hi' });
    expect(r.statusCode).toBe(429);
    const n = calls.length;
    expect((await owner.post(`/orgs/${org}/ai/complete`, { prompt: 'hi' })).statusCode).toBe(429);
    expect(calls).toHaveLength(n);
    mode = 'payment';
    await owner.post(`/orgs/${org}/ai/providers/${provider}/test`); // clears the pause
    expect((await owner.post(`/orgs/${org}/ai/complete`, { prompt: 'hi' })).json().error.code).toBe('NEEDS_PAYMENT');
    mode = 'ok';
  });
});

describe('campaigns', () => {
  let id = '';
  it('waits when the limit is used up, then continues without losing or repeating work', async () => {
    const c = await owner.post(`/orgs/${org}/workspaces/${wsA}/campaigns`, { brief: 'Teach clinics to avoid denials', platforms: ['linkedin', 'facebook'], startDate: '2027-03-01', days: 5, postCount: 5 });
    expect(c.statusCode).toBe(200);
    id = c.json().campaign.id;
    mode = 'limit';
    const w = await campaignJob(org, id);
    expect(w.status).toBe('waiting');
    expect(w.retryInMs).toBeGreaterThan(60_000);
    expect((await owner.get(`/orgs/${org}/campaigns/${id}`)).json().campaign.status).toBe('waiting');
    mode = 'ok';
    const admin = await adminDb();
    await admin.query('update ai_providers set cooldown_until = null');
    await admin.end();
    expect((await campaignJob(org, id)).status).toBe('ready');
    expect((await campaignJob(org, id)).status).toBe('skipped'); // a second delivery does nothing
    const list = (await owner.get(`${posts()}?campaignId=${id}&order=scheduled`)).json().posts;
    expect(list).toHaveLength(5);
    expect(list.every((p: any) => p.status === 'generated' && p.workspaceId === wsA)).toBe(true);
    expect(list[0].scheduledAt).toBe('2027-03-01T14:30:00.000Z'); // 08:30 in Chicago, winter time
    expect(list.filter((p: any) => p.designId)).toHaveLength(1);
    expect(list[0].hashtags).toEqual(['#billing', '#MedicalBilling']);
    const camp = (await owner.get(`/orgs/${org}/campaigns/${id}`)).json().campaign;
    expect(camp.plan.blogIdeas).toEqual(['Idea']);
  });
  it('gives the AI only this company\'s facts', () => {
    const all = JSON.stringify(calls);
    expect(all).toContain('Founded in 2016');
    expect(all).not.toContain('BLUEFIN');
  });
  it('reports unusable answers as a failure a person can retry', async () => {
    mode = 'badjson';
    const c = (await owner.post(`/orgs/${org}/workspaces/${wsA}/campaigns`, { brief: 'Another brief', platforms: ['x'], startDate: '2027-03-01', postCount: 1 })).json().campaign;
    expect((await campaignJob(org, c.id)).status).toBe('failed');
    mode = 'ok';
    expect((await owner.post(`/orgs/${org}/campaigns/${c.id}/resume`)).json().campaign.status).toBe('queued');
    expect((await campaignJob(org, c.id)).status).toBe('ready');
  });
});

describe('posts, approval and versions', () => {
  let id = '';
  const move = (to: string, extra = {}) => owner.post(`${posts()}/${id}/transition`, { to, ...extra });
  it('flags claims that are not verified and needs them confirmed', async () => {
    const r = await owner.post(`/orgs/${org}/workspaces/${wsA}/posts`, { title: 'Claims', platform: 'linkedin', caption: 'We serve 40 clients and raised revenue 28% with guaranteed results.' });
    id = r.json().post.id;
    const flags = r.json().post.flags.map((f: any) => f.text);
    expect(flags).toContain('28%');
    expect(flags).not.toContain('40 clients');
    expect((await move('approved')).json().error.code).toBe('BAD_TRANSITION');
    expect((await move('pending_approval')).statusCode).toBe(200);
    expect((await move('approved')).json().error.code).toBe('FLAGS');
    expect((await move('approved', { acknowledgeFlags: true })).json().post.status).toBe('approved');
  });
  it('editing approved content sends it back; versions can be restored', async () => {
    const e = await owner.patch(`${posts()}/${id}`, { caption: 'Short and clean.' });
    expect(e.json()).toMatchObject({ sentBack: true, post: { status: 'draft', version: 2, flags: [] } });
    expect((await owner.patch(`${posts()}/${id}`, { caption: 'x', version: 1 })).statusCode).toBe(409);
    const back = await owner.post(`${posts()}/${id}/rollback`, { version: 1 });
    expect(back.json().post).toMatchObject({ version: 3 });
    expect(back.json().post.caption).toContain('28%');
    await owner.patch(`${posts()}/${id}`, { caption: 'Short and clean.' });
  });
  it('schedules only in the future, reminds once, and records manual publishing', async () => {
    await move('pending_approval');
    await move('approved');
    expect((await move('scheduled', { scheduledAt: '2020-01-01T00:00:00Z' })).statusCode).toBe(400);
    expect((await move('scheduled', { scheduledAt: new Date(Date.now() + 3600_000).toISOString() })).json().post.status).toBe('scheduled');
    const admin = await adminDb();
    await admin.query("update posts set scheduled_at = now() - interval '1 minute' where id = $1", [id]);
    await admin.end();
    expect((await duePostsScan()).reminded).toBe(1);
    expect((await duePostsScan()).reminded).toBe(0);
    expect((await owner.get(`${posts()}/${id}`)).json().post.status).toBe('scheduled'); // never pretends to be published
    expect((await owner.get(`/orgs/${org}/notifications`)).json().notifications[0].title).toContain('Time to publish');
    expect((await move('published', { publishedUrl: 'javascript:alert(1)' })).statusCode).toBe(400);
    expect((await move('published', { publishedUrl: 'https://www.linkedin.com/feed/x' })).json().post).toMatchObject({ status: 'published', publishedVia: 'manual' });
    expect((await owner.patch(`${posts()}/${id}`, { caption: 'late edit' })).statusCode).toBe(400);
  });
  it('news needs a person to check the source first', async () => {
    id = (await owner.post(`/orgs/${org}/workspaces/${wsB}/posts`, { title: 'News', platform: 'facebook', caption: 'The council approved the new road.' })).json().post.id;
    await move('pending_approval');
    expect((await move('approved')).json().error.code).toBe('NEEDS_VERIFICATION');
    await owner.post(`${posts()}/${id}/verify`, { note: 'Checked the council press release' });
    expect((await move('approved')).json().post.status).toBe('approved');
  });
  it('repeats weekly at the same local time across daylight saving', async () => {
    const p = (await owner.post(`/orgs/${org}/workspaces/${wsA}/posts`, { title: 'Weekly', platform: 'facebook', caption: 'Hello', scheduledAt: '2027-03-08T15:00:00Z' })).json().post; // 09:00 Chicago
    const r = await owner.post(`${posts()}/${p.id}/duplicate`, { repeat: { every: 'week', times: 2 } });
    expect(r.json().posts.map((x: any) => x.scheduledAt)).toEqual(['2027-03-15T14:00:00.000Z', '2027-03-22T14:00:00.000Z']);
    const issues = (await owner.get(`/orgs/${org}/calendar/issues?from=2027-03-01&to=2027-03-31&tz=America/Chicago&workspaceId=${wsA}`)).json().issues;
    expect(issues.some((i: any) => i.kind === 'gap')).toBe(true);
  });
  it('suggests a rewrite without saving it', async () => {
    const p = (await owner.post(`/orgs/${org}/workspaces/${wsA}/posts`, { title: 'R', platform: 'facebook', caption: 'Old text' })).json().post;
    expect((await owner.post(`${posts()}/${p.id}/regenerate`, { section: 'hook' })).json().value).toBe('A better line');
    expect((await owner.get(`${posts()}/${p.id}`)).json().post.hook).toBeNull();
  });
});

describe('designs and images', () => {
  it('turns one topic into a branded carousel, and guards versions', async () => {
    const r = await owner.post(`/orgs/${org}/workspaces/${wsA}/designs/generate`, { topic: '5 reasons medical claims get denied', slides: 4, platform: 'linkedin' });
    expect(r.statusCode).toBe(200);
    const d = r.json().design;
    expect(d.doc.slides).toHaveLength(4);
    expect(r.json().postId).toBeTruthy();
    const p = `/orgs/${org}/workspaces/${wsA}/designs/${d.id}`;
    expect((await owner.put(p, { version: 1, doc: d.doc, checkpoint: true })).json().design.version).toBe(2);
    expect((await owner.put(p, { version: 1, doc: d.doc })).statusCode).toBe(409);
    expect((await owner.put(p, { version: 2, doc: { v: 1, slides: [] } })).statusCode).toBe(400);
    expect((await owner.get(`${p}/versions`)).json().versions).toHaveLength(1);
    expect((await owner.get(`/orgs/${org}/workspaces/${wsB}/designs/${d.id}`)).statusCode).toBe(404);
  });
  it('makes an AI picture, edits a copy and removes a plain background', async () => {
    const admin = await adminDb();
    await admin.query("update ai_providers set kind = 'openai', image_model = 'stub-image' where id = $1", [provider]);
    await admin.end();
    const g = await owner.post(`/orgs/${org}/workspaces/${wsA}/images/generate`, { prompt: 'a tidy desk' });
    expect(g.statusCode).toBe(200);
    const id = g.json().asset.id;
    expect(g.json().asset).toMatchObject({ origin: 'ai', width: 64, probeStatus: 'done' });
    const cut = await owner.post(`/orgs/${org}/workspaces/${wsA}/images/${id}/edit`, { removeBackground: {} });
    const file = await app.inject({ method: 'GET', url: cut.json().asset.url });
    const { data } = await sharp(file.rawPayload).raw().toBuffer({ resolveWithObject: true });
    expect(data[3]).toBe(0); // corner is transparent
    expect(data[(32 * 64 + 32) * 4 + 3]).toBe(255); // subject is kept
    const thumb = await app.inject({ method: 'GET', url: g.json().asset.thumbUrl });
    expect(thumb.headers['content-type']).toBe('image/webp');
    // a picture of one company cannot be used by the other
    expect((await owner.post(`/orgs/${org}/workspaces/${wsB}/posts`, { title: 'x', platform: 'x', mediaIds: [id] })).statusCode).toBe(404);
  });
  it('makes a real MP4 from slides', async () => {
    const d = (await owner.post(`/orgs/${org}/workspaces/${wsA}/designs`, { name: 'Video' })).json().design;
    const one = multipart({ seconds: '1.5' }, { name: '1.png', type: 'image/png', data: png });
    const v = await owner.req('POST', `/orgs/${org}/workspaces/${wsA}/designs/${d.id}/video`, one.body, { 'content-type': one.contentType });
    expect(v.statusCode).toBe(200);
    expect(v.json().asset).toMatchObject({ kind: 'video', mime: 'video/mp4' });
    expect(v.json().asset.sizeBytes).toBeGreaterThan(500);
  });
  it('refuses a font file that is not a font', async () => {
    const mp = multipart({}, { name: 'evil.woff2', type: 'font/woff2', data: Buffer.from('<script>alert(1)</script>') });
    expect((await owner.req('POST', `/orgs/${org}/workspaces/${wsA}/media`, mp.body, { 'content-type': mp.contentType })).statusCode).toBe(415);
  });
});

describe('a client sees only their own company', () => {
  it('is limited everywhere, not only in the menu', async () => {
    expect((await owner.post(`/orgs/${org}/members`, { email: 'client@example.com', name: 'Client', role: 'client' })).statusCode).toBe(400);
    const add = await owner.post(`/orgs/${org}/members`, { email: 'client@example.com', name: 'Client', role: 'client', workspaceIds: [wsB] });
    const c = new Client(app);
    await c.post('/auth/login', { email: 'client@example.com', password: add.json().tempPassword });
    const get = async (p: string) => (await c.get(`/orgs/${org}${p}`));
    expect((await get('/workspaces')).json().workspaces.map((w: any) => w.id)).toEqual([wsB]);
    for (const p of [`/workspaces/${wsA}`, `/workspaces/${wsA}/kb`, `/workspaces/${wsA}/media`, `/workspaces/${wsA}/designs`, `/workspaces/${wsA}/templates`, `/posts?workspaceId=${wsA}`]) expect((await get(p)).statusCode, p).toBe(404);
    expect((await get('/posts')).json().posts.every((p: any) => p.workspaceId === wsB)).toBe(true);
    expect((await get('/campaigns')).json().campaigns).toHaveLength(0);
    expect((await get('/search?q=denied')).json().results).toHaveLength(0);
    expect((await get('/notifications')).json().notifications.every((n: any) => n.workspaceId === wsB)).toBe(true);
    expect((await get('/members')).json().members).toHaveLength(1);
    expect((await get('/audit')).statusCode).toBe(403);
    const foreign = (await owner.get(`${posts()}?workspaceId=${wsA}`)).json().posts[0].id;
    expect((await get(`/posts/${foreign}`)).statusCode).toBe(404);
    expect((await c.post(`${posts()}/${foreign}/transition`, { to: 'draft' })).statusCode).toBe(404);
    expect((await c.post(`/orgs/${org}/workspaces/${wsB}/posts`, { title: 'x', platform: 'x' })).statusCode).toBe(403);
    const dash = (await get('/dashboard?from=2026-01-01T00:00:00Z&to=2028-01-01T00:00:00Z')).json();
    expect(dash.companies.map((x: any) => x.id)).toEqual([wsB]);
    expect(dash.audience.followers).toBeNull();
  });
});
