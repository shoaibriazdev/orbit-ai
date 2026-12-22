// Integration tests: real Fastify app, real PostgreSQL (RLS active), real Redis/Valkey.
// The only stub is a local HTTP server standing in for an AI provider (marked below).
import { createHash } from 'node:crypto';
import { tokenRefreshScan } from '../../worker/src/jobs';
import { vi, afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { Queue } from 'bullmq';
import { totpCode } from '@aisos/core';
import { closePool } from '@aisos/db';
import { adminDb, appDb, Client, makeApp, multipart, PNG_1PX } from './helpers';
import { startFeedStub } from '../../../scripts/e2e/feed-stub';
import { feedScan } from '../../worker/src/jobs';
import { parseFeed, plain } from '@aisos/db';

let app: FastifyInstance;
let owner: Client;
let orgA = '';
let wsA = '';
let stub: Server;
let stubUrl = '';
let editorPassword = '';
let lastStubBody: any = null;

beforeAll(async () => {
  app = await makeApp();
  owner = new Client(app);
  // LOCAL STUB of an OpenAI-compatible provider (format test only, not evidence of a real provider).
  stub = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.headers.authorization !== 'Bearer sk-test-SECRET123') {
        res.statusCode = 401;
        return res.end(JSON.stringify({ error: { message: 'bad key' } }));
      }
      if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'stub-model' }] }));
      const body = JSON.parse(raw);
      lastStubBody = body;
      return res.end(JSON.stringify({ model: body.model, choices: [{ message: { content: 'stub reply' } }], usage: { prompt_tokens: 1000, completion_tokens: 500 } }));
    });
  });
  await new Promise<void>((r) => stub.listen(0, '127.0.0.1', () => r()));
  stubUrl = `http://127.0.0.1:${(stub.address() as AddressInfo).port}/v1`;
});

afterAll(async () => {
  await app.close();
  await closePool();
  await new Promise<void>((r) => stub.close(() => r()));
});

describe('setup and authentication', () => {
  it('reports first-run setup and rejects weak passwords', async () => {
    expect((await owner.get('/auth/setup-status')).json()).toEqual({ needsSetup: true });
    const weak = await owner.post('/auth/setup', { name: 'A', email: 'a@x.com', password: 'short', orgName: 'X' });
    expect(weak.statusCode).toBe(400);
  });

  it('creates the platform admin and organization once', async () => {
    const r = await owner.post('/auth/setup', { name: 'Shoaib', email: 'owner@example.com', password: 'Str0ng-pass-123', orgName: 'Agency A' });
    expect(r.statusCode).toBe(200);
    expect(r.json().requireAdmin2fa).toBe(false);
    orgA = r.json().orgId;
    const again = await new Client(app).post('/auth/setup', { name: 'B', email: 'b@example.com', password: 'Str0ng-pass-123', orgName: 'B' });
    expect(again.statusCode).toBe(409);
    const me = (await owner.get('/auth/me')).json();
    expect(me.requireAdmin2fa).toBe(false);
    expect(me.user.isPlatformAdmin).toBe(true);
    expect(me.orgs[0]).toMatchObject({ id: orgA, role: 'owner' });
  });

  it('blocks state-changing requests without the CSRF header', async () => {
    const r = await app.inject({ method: 'POST', url: '/auth/logout', headers: { cookie: owner.cookie } });
    expect(r.statusCode).toBe(403);
  });

  it('rejects wrong passwords and accepts correct ones', async () => {
    const c = new Client(app);
    expect((await c.post('/auth/login', { email: 'owner@example.com', password: 'wrong-password-1' })).statusCode).toBe(401);
    const ok = await c.post('/auth/login', { email: 'OWNER@example.com', password: 'Str0ng-pass-123' });
    expect(ok.json()).toEqual({ ok: true, mfaRequired: false });
    expect((await c.get('/auth/me')).statusCode).toBe(200);
    await c.post('/auth/logout');
    expect((await c.get('/auth/me')).statusCode).toBe(401);
  });
});

describe('companies, brand and knowledge base', () => {
  it('creates a company with a brand profile', async () => {
    const r = await owner.post(`/orgs/${orgA}/workspaces`, { name: 'Mobile Cares', industry: 'Phone repair', website: 'https://mobilecares.site', country: 'US' });
    expect(r.statusCode).toBe(200);
    wsA = r.json().workspace.id;
    const b = await owner.put(`/orgs/${orgA}/workspaces/${wsA}/brand`, {
      tagline: 'Fast phone repair',
      voice: 'Friendly, simple English',
      colors: [{ name: 'Primary', hex: '#4169E1' }],
      languages: ['en', 'ur'],
      dontSay: ['guaranteed results'],
    });
    expect(b.statusCode).toBe(200);
    expect(b.json().brand.colors[0].hex).toBe('#4169E1');
    const bad = await owner.put(`/orgs/${orgA}/workspaces/${wsA}/brand`, { colors: [{ name: 'x', hex: 'red' }] });
    expect(bad.statusCode).toBe(400);
  });

  it('verification is cleared when verified knowledge is edited', async () => {
    const created = await owner.post(`/orgs/${orgA}/workspaces/${wsA}/kb`, { kind: 'price', title: 'Screen repair', content: 'iPhone 13 screen: $129', verified: true });
    expect(created.json().item.verified).toBe(true);
    const id = created.json().item.id;
    const edited = await owner.patch(`/orgs/${orgA}/workspaces/${wsA}/kb/${id}`, { content: 'iPhone 13 screen: $139' });
    expect(edited.json().item.verified).toBe(false);
    const list = await owner.get(`/orgs/${orgA}/workspaces/${wsA}/kb?kind=price`);
    expect(list.json().items).toHaveLength(1);
  });
});

describe('tenant isolation and roles', () => {
  let editor: Client;
  let orgB = '';
  let wsB = '';

  it('adds a member with a one-time password and enforces their role', async () => {
    const add = await owner.post(`/orgs/${orgA}/members`, { email: 'editor@example.com', name: 'Ed', role: 'editor' });
    expect(add.statusCode).toBe(200);
    const temp = add.json().tempPassword;
    editorPassword = temp;
    expect(temp).toBeTruthy();
    editor = new Client(app);
    expect((await editor.post('/auth/login', { email: 'editor@example.com', password: temp })).statusCode).toBe(200);
    // editor can read companies but not configure AI or manage members
    expect((await editor.get(`/orgs/${orgA}/workspaces`)).statusCode).toBe(200);
    expect((await editor.post(`/orgs/${orgA}/ai/providers`, { kind: 'ollama', label: 'x', defaultModel: 'm' })).statusCode).toBe(403);
    expect((await editor.post(`/orgs/${orgA}/members`, { email: 'z@example.com', name: 'Z', role: 'analyst' })).statusCode).toBe(403);
    // admins cannot create owners
    const promote = await owner.patch(`/orgs/${orgA}/members/${add.json().userId}`, { role: 'admin' });
    expect(promote.statusCode).toBe(200);
  });

  it('a second organization is invisible to the first', async () => {
    const r = await editor.post('/orgs', { name: 'Agency B' });
    orgB = r.json().org.id;
    const ws = await editor.post(`/orgs/${orgB}/workspaces`, { name: 'Secret Client' });
    wsB = ws.json().workspace.id;

    // Owner of A has no membership in B
    expect((await owner.get(`/orgs/${orgB}/workspaces`)).statusCode).toBe(404);
    // Using A's org id with B's workspace id must not leak (RLS)
    expect((await owner.get(`/orgs/${orgA}/workspaces/${wsB}`)).statusCode).toBe(404);
    expect((await owner.get(`/orgs/${orgA}/workspaces/${wsB}/kb`)).statusCode).toBe(404);
    const listA = (await owner.get(`/orgs/${orgA}/workspaces`)).json().workspaces.map((w: any) => w.id);
    expect(listA).toContain(wsA);
    expect(listA).not.toContain(wsB);
  });

  it('RLS holds at the database level for the app role', async () => {
    const db = await appDb();
    try {
      await db.query('begin');
      // no org selected: no tenant rows at all
      expect((await db.query('select count(*)::int n from workspaces')).rows[0].n).toBe(0);
      await db.query("select set_config('app.org_id', $1, true)", [orgA]);
      expect((await db.query('select count(*)::int n from workspaces where id = $1', [wsB])).rows[0].n).toBe(0);
      // cannot write a row for another org
      await expect(db.query("insert into workspaces (org_id, name) values ($1, 'x')", [orgB])).rejects.toThrow(/row-level security/);
      await db.query('rollback');
      // the app role has no DELETE privilege anywhere, and cannot edit the audit log
      await expect(db.query('delete from workspaces')).rejects.toThrow(/permission denied/);
      await expect(db.query("update audit_log set action = 'x'")).rejects.toThrow(/permission denied/);
    } finally {
      await db.end();
    }
  });
});

describe('audit log', () => {
  it('verifies the hash chain and detects tampering', async () => {
    const ok = await owner.get(`/orgs/${orgA}/audit/verify`);
    expect(ok.json()).toMatchObject({ ok: true });
    expect(ok.json().checked).toBeGreaterThan(3);
    const entries = (await owner.get(`/orgs/${orgA}/audit?limit=5`)).json().entries;
    expect(entries[0].action).toBeTruthy();

    const admin = await adminDb();
    try {
      const id = entries.at(-1).id;
      await admin.query(`update audit_log set data = '{"tampered":true}' where id = $1`, [id]);
      const bad = await owner.get(`/orgs/${orgA}/audit/verify`);
      expect(bad.json()).toMatchObject({ ok: false, brokenAtId: String(id) });
    } finally {
      await admin.end();
    }
  });
});

describe('AI providers (stub endpoint)', () => {
  let providerId = '';

  it('stores the API key encrypted and never returns it', async () => {
    // New organisations start in free mode; this provider has a price, so the owner turns free mode off.
    expect((await owner.patch(`/orgs/${orgA}/ai/settings`, { freeMode: false })).statusCode).toBe(200);
    const r = await owner.post(`/orgs/${orgA}/ai/providers`, {
      kind: 'openai_compatible', label: 'Stub', baseUrl: stubUrl, apiKey: 'sk-test-SECRET123', defaultModel: 'stub-model',
      monthlyBudgetUsd: 0.01, priceInputPerM: 5, priceOutputPerM: 10,
    });
    expect(r.statusCode).toBe(200);
    providerId = r.json().provider.id;
    expect(JSON.stringify(r.json())).not.toContain('SECRET123');
    expect(r.json().provider.hasApiKey).toBe(true);
    const admin = await adminDb();
    try {
      const raw = (await admin.query('select api_key_enc from ai_providers where id = $1', [providerId])).rows[0].api_key_enc;
      expect(raw).not.toContain('SECRET123');
      expect(raw.startsWith('v1:')).toBe(true);
    } finally {
      await admin.end();
    }
  });

  it('tests the connection, completes, meters usage and enforces the budget', async () => {
    const t = await owner.post(`/orgs/${orgA}/ai/providers/${providerId}/test`);
    expect(t.json()).toMatchObject({ ok: true, models: ['stub-model'] });
    await owner.post(`/orgs/${orgA}/workspaces/${wsA}/kb`, { kind: 'location', title: 'Opening hours', content: 'Mon-Fri 11am-7pm', verified: true });
    const c1 = await owner.post(`/orgs/${orgA}/ai/complete`, { prompt: 'hello', workspaceId: wsA, useCompanyContext: true });
    expect(c1.statusCode).toBe(200);
    // Only VERIFIED knowledge reaches the model: the unverified price edited earlier must not.
    expect(c1.json().grounding).toEqual({ brand: true, facts: 1 });
    const sys = lastStubBody.messages[0];
    expect(sys.role).toBe('system');
    expect(sys.content).toContain('Mon-Fri 11am-7pm');
    expect(sys.content).not.toContain('$139');
    expect(sys.content).toContain('guaranteed results'); // brand "never say" rule
    expect(c1.json()).toMatchObject({ text: 'stub reply', inputTokens: 1000, outputTokens: 500 });
    expect(c1.json().costUsd).toBeCloseTo(0.01); // 1000*5/1e6 + 500*10/1e6
    // budget of $0.01 is now used up -> provider skipped
    const c2 = await owner.post(`/orgs/${orgA}/ai/complete`, { prompt: 'again' });
    expect(c2.statusCode).toBe(502);
    expect(c2.json().error.message).toMatch(/budget/);
    const usage = (await owner.get(`/orgs/${orgA}/ai/usage`)).json();
    expect(usage.byModel[0]).toMatchObject({ model: 'stub-model', calls: 1, input_tokens: 1000 });
  });

  it('rejects private endpoints when not allowed', async () => {
    process.env.AI_ALLOW_PRIVATE_ENDPOINTS = 'false';
    try {
      const r = await owner.post(`/orgs/${orgA}/ai/providers`, { kind: 'openai_compatible', label: 'Internal', baseUrl: 'http://169.254.169.254/v1', defaultModel: 'x' });
      expect(r.statusCode).toBe(400);
      expect(r.json().error.code).toBe('UNSAFE_URL');
    } finally {
      process.env.AI_ALLOW_PRIVATE_ENDPOINTS = 'true';
    }
  });
});

describe('media library', () => {
  it('uploads, enqueues a probe job, serves a signed URL and archives', async () => {
    const mp = multipart({ license: 'Own footage' }, { name: 'logo.png', type: 'image/png', data: PNG_1PX });
    const up = await owner.req('POST', `/orgs/${orgA}/workspaces/${wsA}/media`, mp.body, { 'content-type': mp.contentType });
    expect(up.statusCode).toBe(200);
    const asset = up.json().asset;
    expect(asset).toMatchObject({ kind: 'image', sizeBytes: PNG_1PX.length, license: 'Own footage', probeStatus: 'pending' });

    const q = new Queue('media', { connection: { host: '127.0.0.1', port: 6379, db: 15 } });
    try {
      const job = await q.getJob(`probe-${asset.id}`);
      expect(job?.name).toBe('probe');
      expect(job?.data.orgId).toBe(orgA);
    } finally {
      await q.close();
    }

    const detail = (await owner.get(`/orgs/${orgA}/workspaces/${wsA}/media/${asset.id}`)).json();
    const file = await app.inject({ method: 'GET', url: detail.url });
    expect(file.statusCode).toBe(200);
    expect(Buffer.from(file.rawPayload).equals(PNG_1PX)).toBe(true);
    const tampered = await app.inject({ method: 'GET', url: detail.url.replace(/sig=.{4}/, 'sig=AAAA') });
    expect(tampered.statusCode).toBe(403);

    const arch = await owner.post(`/orgs/${orgA}/workspaces/${wsA}/media/${asset.id}/archive`, { archived: true });
    expect(arch.statusCode).toBe(200);
    expect((await owner.get(`/orgs/${orgA}/workspaces/${wsA}/media`)).json().assets).toHaveLength(0);
  });

  it('rejects unsupported file types', async () => {
    const mp = multipart({}, { name: 'run.exe', type: 'application/octet-stream', data: Buffer.from('MZ') });
    const r = await owner.req('POST', `/orgs/${orgA}/workspaces/${wsA}/media`, mp.body, { 'content-type': mp.contentType });
    expect(r.statusCode).toBe(415);
  });
});

describe('social accounts', () => {
  it('lists platforms honestly and refuses unbuilt connections', async () => {
    const r = (await owner.get(`/orgs/${orgA}/workspaces/${wsA}/social`)).json();
    expect(r.providers).toHaveLength(9);
    expect(r.providers.every((p: any) => p.implemented === false && p.platformAppConfigured === false)).toBe(true);
    const c = await owner.post(`/orgs/${orgA}/workspaces/${wsA}/social/youtube/connect`);
    expect(c.statusCode).toBe(409);
    const f = await owner.post(`/orgs/${orgA}/workspaces/${wsA}/social/facebook/connect`);
    expect([f.statusCode, f.json().code ?? f.json().error?.code]).toEqual([409, 'CONFIG']);
  });

  it('platform admin can store OAuth app credentials encrypted', async () => {
    const s = await owner.put('/platform/oauth-apps/youtube', { clientId: 'client-123456789.apps.googleusercontent.com', clientSecret: 'GOCSPX-supersecret' });
    expect(s.statusCode).toBe(200);
    const settings = (await owner.get('/platform/settings')).json();
    const yt = settings.oauthApps.find((a: any) => a.provider === 'youtube');
    expect(yt.configured).toBe(true);
    expect(JSON.stringify(settings)).not.toContain('supersecret');
    const admin = await adminDb();
    try {
      const raw = (await admin.query("select secret_enc from platform_settings where key = 'oauth.youtube'")).rows[0].secret_enc;
      expect(raw).not.toContain('supersecret');
    } finally {
      await admin.end();
    }
  });

  it('YouTube simulation: binds PKCE, prevents replay, refreshes and handles revocation', async () => {
    const path = `/orgs/${orgA}/workspaces/${wsA}/social`;
    const start = await owner.post(path + '/youtube/connect');
    expect(start.body).not.toContain('supersecret');
    const params = new URL(start.json().url).searchParams;
    expect(params.get('code_challenge_method')).toBe('S256');
    const callback = '/oauth/youtube/callback?code=mock&state=' + params.get('state');
    expect((await new Client(app).get(callback)).statusCode).toBe(401);
    const mock = vi.spyOn(globalThis,'fetch')
      .mockResolvedValueOnce(Response.json({access_token:'access-secret',refresh_token:'refresh-secret',scope:params.get('scope'),expires_in:60}))
      .mockResolvedValueOnce(Response.json({items:[{id:'UCmock',snippet:{title:'Simulation'}}]}))
      .mockResolvedValueOnce(Response.json({access_token:'new-secret',expires_in:60}))
      .mockResolvedValueOnce(Response.json({error:'invalid_grant'},{status:400}))
      .mockRejectedValue(new Error('Unexpected request'));
    try {
      expect((await owner.get(callback)).headers.location).toBe('/accounts?youtube=connected');
      const verifier = (mock.mock.calls[0][1]!.body as URLSearchParams).get('code_verifier')!;
      expect(createHash('sha256').update(verifier).digest('base64url')).toBe(params.get('code_challenge'));
      expect((await owner.get(callback)).statusCode).toBe(400);
      const listing = await owner.get(path);
      expect(listing.body).not.toContain('-secret');
      expect(listing.body).toContain('Simulation');
      await tokenRefreshScan();
      expect((mock.mock.calls[2][1]!.body as URLSearchParams).get('refresh_token')).toBe('refresh-secret');
      await tokenRefreshScan();
      expect((await owner.get(path)).body).toContain('needs_reconnect');
    } finally { mock.mockRestore(); }
  });

  it('X login: one-time request, encrypted access, renewal and revocation', async () => {
    const path = `/orgs/${orgA}/workspaces/${wsA}/social`;
    await owner.put('/platform/oauth-apps/x', { clientId: 'x-client', clientSecret: 'x-app-secret' });
    const url = new URL((await owner.post(path + '/x/connect')).json().url);
    expect(url.origin + url.pathname).toBe('https://x.com/i/oauth2/authorize');
    expect(new URL(url.searchParams.get('redirect_uri')!).hostname).toBe('127.0.0.1');
    const callback = '/oauth/x/callback?code=one&state=' + url.searchParams.get('state');
    // Without an Orbit login the browser is sent on once, and after that it is refused.
    const hop = await new Client(app).get(callback);
    expect(hop.statusCode).toBe(302);
    expect(hop.headers.location).toContain('hop=1');
    expect((await new Client(app).get(callback + '&hop=1')).statusCode).toBe(401);
    expect((await owner.get(callback.replace('/x/', '/pinterest/').replace(/state=.{4}/, 'state=AAAA'))).statusCode).toBe(400);
    const mock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ access_token: 'x-access-one', refresh_token: 'x-refresh-one', expires_in: 60 }))
      .mockResolvedValueOnce(Response.json({ data: { id: '5', username: 'sample' } }))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ access_token: 'x-access-two', refresh_token: 'x-refresh-two', expires_in: 60 }))
      .mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }))
      .mockRejectedValue(new Error('Unexpected request'));
    const status = async () => (await owner.get(path)).json().providers.find((p: any) => p.id === 'x').accounts[0].status;
    try {
      expect((await owner.get(callback)).headers.location).toContain('connect=done');
      expect((await owner.get(callback)).statusCode).toBe(400);
      const verifier = (mock.mock.calls[0][1]!.body as URLSearchParams).get('code_verifier')!;
      expect(createHash('sha256').update(verifier).digest('base64url')).toBe(url.searchParams.get('code_challenge'));
      expect((await owner.get(path)).body).not.toMatch(/x-access|x-refresh|x-app-secret/);
      const admin = await adminDb();
      try { expect(JSON.stringify((await admin.query("select * from social_accounts where provider = 'x'")).rows)).not.toMatch(/x-access|x-refresh/); } finally { await admin.end(); }
      await tokenRefreshScan(); // the platform is down: keep the account
      expect(await status()).toBe('connected');
      await tokenRefreshScan();
      expect((mock.mock.calls[3][1]!.body as URLSearchParams).get('refresh_token')).toBe('x-refresh-one');
      await tokenRefreshScan(); // access was taken back
      expect((mock.mock.calls[4][1]!.body as URLSearchParams).get('refresh_token')).toBe('x-refresh-two');
      expect(await status()).toBe('needs_reconnect');
    } finally { mock.mockRestore(); }
  });

  it('disconnect wipes stored tokens', async () => {
    const admin = await adminDb();
    let id = '';
    try {
      id = (
        await admin.query(
          `insert into social_accounts (org_id, workspace_id, provider, external_id, display_name, token_enc, refresh_enc)
           values ($1,$2,'youtube','UC123','Test channel','v1:a:b:c','v1:a:b:c') returning id`,
          [orgA, wsA],
        )
      ).rows[0].id;
    } finally {
      await admin.end();
    }
    const r = await owner.post(`/orgs/${orgA}/workspaces/${wsA}/social/accounts/${id}/disconnect`);
    expect(r.json().account.status).toBe('disconnected');
    const admin2 = await adminDb();
    try {
      const row = (await admin2.query('select token_enc, refresh_enc from social_accounts where id = $1', [id])).rows[0];
      expect(row).toEqual({ token_enc: null, refresh_enc: null });
    } finally {
      await admin2.end();
    }
  });
});

describe('Claude panel (Claude Code on this PC)', () => {
  it('is off unless Orbit runs locally, is only for the owner, and is closed to tokens', async () => {
    const before = { on: process.env.ORBIT_LOCAL_CLAUDE, bin: process.env.CLAUDE_BIN, out: process.env.CLAUDE_STUB_LOGGED_OUT };
    try {
      delete process.env.ORBIT_LOCAL_CLAUDE;
      expect((await owner.get(`/orgs/${orgA}/claude-local/status`)).json()).toMatchObject({ available: false, reason: expect.stringMatching(/your own PC/) });
      expect((await owner.post(`/orgs/${orgA}/claude-local/chat`, { message: 'hi' })).statusCode).toBe(409);

      process.env.ORBIT_LOCAL_CLAUDE = 'on';
      process.env.CLAUDE_BIN = new URL('../../../scripts/e2e/claude-stub.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
      process.env.CLAUDE_STUB_LOGGED_OUT = '1';
      const out = (await owner.get(`/orgs/${orgA}/claude-local/status`)).json();
      expect(out).toMatchObject({ available: false, installed: true, loggedIn: false, reason: expect.stringMatching(/claude auth login/) });
      expect((await owner.post(`/orgs/${orgA}/claude-local/chat`, { message: 'hi' })).json().error.code).toBe('CLAUDE_UNAVAILABLE');
      delete process.env.CLAUDE_STUB_LOGGED_OUT;
      expect((await owner.get(`/orgs/${orgA}/claude-local/status`)).json()).toMatchObject({ available: true, loggedIn: true });

      const added = await owner.post(`/orgs/${orgA}/members`, { email: 'panel@example.com', name: 'Pat', role: 'admin' });
      const editor = new Client(app);
      expect((await editor.post('/auth/login', { email: 'panel@example.com', password: added.json().tempPassword })).statusCode).toBe(200);
      expect((await editor.get(`/orgs/${orgA}/claude-local/status`)).json()).toMatchObject({ available: false, ownerOnly: true });
      expect((await editor.post(`/orgs/${orgA}/claude-local/chat`, { message: 'hi' })).statusCode).toBe(403);
      const { token } = (await owner.post('/auth/tokens', { name: 'panel test', days: 1 })).json();
      const viaToken = await app.inject({ method: 'POST', url: `/orgs/${orgA}/claude-local/chat`, payload: { message: 'hi' }, headers: { authorization: `Bearer ${token}` } });
      expect(viaToken.statusCode).toBe(403); // Claude cannot start another Claude
    } finally {
      for (const [k, v] of [['ORBIT_LOCAL_CLAUDE', before.on], ['CLAUDE_BIN', before.bin], ['CLAUDE_STUB_LOGGED_OUT', before.out]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  });
});

describe('trends and news feeds', () => {
  it('reads RSS and Google Trends feeds as plain text with safe links', async () => {
    const { NEWS_RSS, TRENDS_RSS } = await import('../../../scripts/e2e/feed-stub');
    const news = parseFeed(NEWS_RSS);
    expect(news.items).toHaveLength(2);
    expect(news.items[0].summary).toBe('The agency published new guidance & FAQs.');
    expect(news.items[1].link).toBeNull(); // javascript: links are dropped
    const trends = parseFeed(TRENDS_RSS).items[0];
    expect(trends).toMatchObject({ title: 'health card', traffic: '20000+' });
    expect(trends.related[0]).toMatchObject({ title: 'Province extends health card cover', source: 'Example News' });
    expect(() => parseFeed('<html><body>hi</body></html>')).toThrow(/not an RSS/);
    expect(plain('a &#39;b&#x27; &lt;c&gt;', 50)).toBe("a 'b' <c>");
  });

  it('adds sources, refuses private addresses and non-feeds, and turns a story into a sourced draft', async () => {
    const { server, origin } = await startFeedStub();
    const before = process.env.FEED_TEST_ORIGIN;
    try {
      // Without the test origin, a local address is refused like any private network.
      expect((await owner.post(`/orgs/${orgA}/workspaces/${wsA}/feeds`, { kind: 'news', url: `${origin}/news.xml` })).statusCode).toBe(400);
      process.env.FEED_TEST_ORIGIN = origin;
      expect((await owner.post(`/orgs/${orgA}/workspaces/${wsA}/feeds`, { kind: 'news', url: `${origin}/page` })).json().error.message).toMatch(/not an RSS/);
      expect((await owner.post(`/orgs/${orgA}/workspaces/${wsA}/feeds`, { kind: 'news', url: 'http://169.254.169.254/latest' })).statusCode).toBe(400);
      expect((await owner.post(`/orgs/${orgA}/workspaces/${wsA}/feeds`, { kind: 'trends', geo: 'P1' })).statusCode).toBe(400);
      const added = await owner.post(`/orgs/${orgA}/workspaces/${wsA}/feeds`, { kind: 'news', url: `${origin}/moved` }); // follows a redirect on the same test origin
      expect(added.statusCode, added.body).toBe(200);
      expect(added.json()).toMatchObject({ added: 2, feed: { name: 'Billing Weekly', kind: 'news', lastError: null } });
      const feedId = added.json().feed.id;
      expect((await owner.post(`/orgs/${orgA}/feeds/${feedId}/refresh`)).json().added).toBe(0); // no duplicates

      const stories = (await owner.get(`/orgs/${orgA}/workspaces/${wsA}/stories?kind=news`)).json().stories;
      expect(stories.map((s: any) => s.title)).toEqual(['CMS updates telehealth billing guidance', 'Clinics report fewer denials after eligibility checks']);
      const story = stories[0];
      const draft = await owner.post(`/orgs/${orgA}/stories/${story.id}/draft`, { platform: 'linkedin', withAi: false });
      expect(draft.statusCode, draft.body).toBe(200);
      expect(draft.json().post).toMatchObject({ status: 'idea', contentType: 'news', linkUrl: 'https://example.org/news/telehealth', title: story.title });
      const full = (await owner.get(`/orgs/${orgA}/posts/${draft.json().post.id}`)).json();
      expect(JSON.stringify(full)).toContain('Check the source before this is published');
      expect((await owner.get(`/orgs/${orgA}/workspaces/${wsA}/stories?kind=news`)).json().stories[0]).toMatchObject({ status: 'used', postId: draft.json().post.id });

      const hidden = await owner.post(`/orgs/${orgA}/stories/${stories[1].id}/dismiss`, {});
      expect(hidden.json().story.status).toBe('dismissed');
      expect((await owner.get(`/orgs/${orgA}/workspaces/${wsA}/stories`)).json().stories).toHaveLength(1);

      // The worker checks due feeds by itself.
      const admin = await adminDb();
      try { await admin.query("update feed_sources set last_fetched_at = now() - interval '2 hours' where id = $1", [feedId]); } finally { await admin.end(); }
      const scan = await feedScan();
      expect(scan.checked).toBeGreaterThanOrEqual(1);

      // Turning a source off hides its stories; nothing is deleted.
      expect((await owner.patch(`/orgs/${orgA}/feeds/${feedId}`, { enabled: false })).json().feed.enabled).toBe(false);
      expect((await owner.get(`/orgs/${orgA}/workspaces/${wsA}/stories`)).json().stories).toHaveLength(0);
      expect((await owner.patch(`/orgs/${orgA}/feeds/${feedId}`, { enabled: true })).statusCode).toBe(200);
    } finally {
      if (before === undefined) delete process.env.FEED_TEST_ORIGIN; else process.env.FEED_TEST_ORIGIN = before;
      server.close();
    }
  });
});

describe('personal access tokens (Claude)', () => {
  const as = (token: string, method: string, url: string, payload?: unknown) =>
    app.inject({ method: method as any, url, payload: payload as any, headers: { authorization: `Bearer ${token}` } });

  it('works like the person for content, is refused for sign-in, keys, team and approvals, and can be removed', async () => {
    const made = await owner.post('/auth/tokens', { name: 'Claude test', days: 7 });
    expect(made.statusCode).toBe(200);
    const { token, id } = made.json();
    expect(token).toMatch(/^orb_/);
    expect((await owner.get('/auth/tokens')).body).not.toContain(token); // shown only once
    const admin = await adminDb();
    try { expect((await admin.query('select token_hash from api_tokens where id = $1', [id])).rows[0].token_hash).not.toContain(token.slice(4, 20)); } finally { await admin.end(); }

    expect((await as(token, 'GET', '/orgs')).json().orgs.some((o: any) => o.id === orgA)).toBe(true);
    const post = await as(token, 'POST', `/orgs/${orgA}/workspaces/${wsA}/posts`, { title: 'Written by Claude', platform: 'linkedin', caption: 'Check eligibility before every visit.' });
    expect(post.statusCode).toBe(200); // no CSRF header needed with a token and no cookie
    const postId = post.json().post.id;
    expect((await as(token, 'POST', `/orgs/${orgA}/posts/${postId}/transition`, { to: 'pending_approval' })).statusCode).toBe(200);
    for (const to of ['approved', 'scheduled', 'published']) expect((await as(token, 'POST', `/orgs/${orgA}/posts/${postId}/transition`, { to })).json().error?.code ?? 'x').toMatch(/HUMAN_ONLY|BAD_TRANSITION/);
    expect((await as(token, 'POST', `/orgs/${orgA}/posts/${postId}/transition`, { to: 'approved' })).statusCode).toBe(403);
    expect((await as(token, 'POST', `/orgs/${orgA}/posts/${postId}/verify`, { note: 'checked the source' })).statusCode).toBe(403);
    expect((await as(token, 'POST', `/orgs/${orgA}/posts/bulk`, { ids: [postId], to: 'approved' })).statusCode).toBe(403);

    for (const [m, url, body] of [
      ['GET', '/auth/tokens'], ['POST', '/auth/tokens', { name: 'x' }], ['POST', '/auth/password', { currentPassword: 'a', newPassword: 'b' }], ['GET', '/platform/settings'],
      ['GET', `/orgs/${orgA}/ai/providers`], ['GET', `/orgs/${orgA}/members`], ['PATCH', `/orgs/${orgA}`, { name: 'x' }], ['POST', `/orgs/${orgA}/autopilot`, { stopped: true }],
      ['POST', `/orgs/${orgA}/workspaces/${wsA}/social/facebook/connect`, {}],
    ] as [string, string, unknown?][]) expect([url, (await as(token, m, url, body)).statusCode]).toEqual([url, 403]);

    // A token sent along with a browser cookie still needs the CSRF header.
    const mixed = await app.inject({ method: 'POST', url: `/orgs/${orgA}/workspaces/${wsA}/posts`, payload: { title: 'x', platform: 'linkedin' } as any, headers: { authorization: `Bearer ${token}`, cookie: owner.cookie } });
    expect(mixed.statusCode).toBe(403);
    expect((await as('orb_' + 'x'.repeat(43), 'GET', '/orgs')).statusCode).toBe(401);

    expect((await owner.post(`/auth/tokens/${id}/revoke`)).statusCode).toBe(200);
    expect((await as(token, 'GET', '/orgs')).statusCode).toBe(401);
  });
});

describe('emergency stop', () => {
  it('stops and resumes autopilot for an organization', async () => {
    await owner.post(`/orgs/${orgA}/autopilot`, { stopped: true, reason: 'test' });
    expect((await owner.get(`/orgs/${orgA}/overview`)).json().autopilot.orgStopped).toBe(true);
    await owner.post(`/orgs/${orgA}/autopilot`, { stopped: false });
    expect((await owner.get(`/orgs/${orgA}/overview`)).json().autopilot.orgStopped).toBe(false);
  });
});

describe('two-factor authentication', () => {
  it('enables TOTP, then requires the code at login', async () => {
    const s = (await owner.post('/auth/2fa/setup')).json();
    expect(s.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
    expect((await owner.post('/auth/2fa/enable', { code: '000000' })).statusCode).toBe(400);
    expect((await owner.post('/auth/2fa/enable', { code: totpCode(s.secret) })).statusCode).toBe(200);

    const c = new Client(app);
    const l = await c.post('/auth/login', { email: 'owner@example.com', password: 'Str0ng-pass-123' });
    expect(l.json().mfaRequired).toBe(true);
    expect((await c.get('/auth/me')).statusCode).toBe(401); // half-signed-in session has no access
    expect((await c.post('/auth/login/mfa', { code: '123456' })).statusCode).toBe(401);
    expect((await c.post('/auth/login/mfa', { code: totpCode(s.secret) })).statusCode).toBe(200);
    expect((await c.get('/auth/me')).statusCode).toBe(200);
  });

  it('REQUIRE_ADMIN_2FA blocks admins without 2FA', async () => {
    process.env.REQUIRE_ADMIN_2FA = 'true';
    try {
      const c = new Client(app);
      expect((await c.post('/auth/login', { email: 'editor@example.com', password: editorPassword })).statusCode).toBe(200);
      expect((await c.get('/auth/me')).json().requireAdmin2fa).toBe(true);
      const blocked = await c.get(`/orgs/${orgA}/workspaces`); // editor was promoted to admin and has no 2FA
      expect(blocked.statusCode).toBe(403);
      expect(blocked.json().error.code).toBe('MFA_REQUIRED');
      expect((await owner.get(`/orgs/${orgA}/workspaces`)).statusCode).toBe(200); // owner has 2FA
    } finally {
      process.env.REQUIRE_ADMIN_2FA = 'false';
    }
  });
});

describe('Video Studio, Voice Studio and Automation Builder', () => {
  const waitJob = async (id: string) => {
    for (let i = 0; i < 240; i++) {
      const j = (await owner.get(`/orgs/${orgA}/studio/jobs/${id}`)).json().job;
      if (j.status === 'done' || j.status === 'failed') return j;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('job did not finish');
  };

  it('works out the next run of a schedule in the company time zone', async () => {
    const { nextRun } = await import('@aisos/engine');
    const after = new Date('2026-12-21T05:00:00Z'); // Monday 10:00 in Pakistan
    expect(nextRun({ type: 'schedule', every: 'day', at: '09:00', tz: 'Asia/Karachi' }, after).toISOString()).toBe('2026-12-22T04:00:00.000Z');
    expect(nextRun({ type: 'schedule', every: 'day', at: '11:30', tz: 'Asia/Karachi' }, after).toISOString()).toBe('2026-12-21T06:30:00.000Z');
    expect(nextRun({ type: 'schedule', every: 'week', at: '09:00', weekday: 1, tz: 'Asia/Karachi' }, after).toISOString()).toBe('2026-12-28T04:00:00.000Z');
  });

  it('refuses rules that cannot work, and runs a rule that sends new drafts for approval', async () => {
    const base = `/orgs/${orgA}/workspaces/${wsA}/automations`;
    const bad = await owner.post(base, { name: 'x', trigger: { type: 'schedule', every: 'day', at: '09:00' }, action: { type: 'send_for_approval' } });
    expect(bad.statusCode).toBe(400);
    expect((await owner.post(base, { name: 'x', trigger: { type: 'post_status', status: 'approved' }, action: { type: 'draft_posts', platforms: ['linkedin'] } })).statusCode).toBe(400);
    const made = await owner.post(base, { name: 'New drafts to approval', trigger: { type: 'post_status', status: 'draft' }, action: { type: 'send_for_approval' } });
    expect(made.statusCode, made.body).toBe(200);
    const rule = made.json().automation;
    expect(rule.summary).toBe('When a post becomes draft, send it for approval.');

    await new Promise((r) => setTimeout(r, 20));
    const post = (await owner.post(`/orgs/${orgA}/workspaces/${wsA}/posts`, { title: 'Rule test post', platform: 'linkedin', caption: 'Plain words.' })).json().post;
    const { runAutomation } = await import('@aisos/engine');
    const deps = { enqueueCampaign: async () => undefined, assertAllowed: async () => undefined };
    expect(await runAutomation(orgA, rule.id, deps)).toBe('Sent 1 draft for approval.');
    expect((await owner.get(`/orgs/${orgA}/posts/${post.id}`)).json().post.status).toBe('pending_approval');
    expect(await runAutomation(orgA, rule.id, deps)).toBe('nothing new');

    const off = await owner.req('PATCH', `/orgs/${orgA}/automations/${rule.id}`, { archived: true });
    expect(off.json().automation.status).toBe('archived');
    expect(await runAutomation(orgA, rule.id, deps)).toBe('not active');
    expect((await owner.get(base)).json().automations.some((r: any) => r.id === rule.id)).toBe(false);
  });

  it('edits a video into a new file, and makes a voiceover with a computer voice', async () => {
    const { execFileSync } = await import('node:child_process');
    const { mkdtempSync, readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'orbit-test-'));
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'clip.mp4')]);
    const mp = multipart({ license: 'Own footage' }, { name: 'clip.mp4', type: 'video/mp4', data: readFileSync(join(dir, 'clip.mp4')) });
    const up = await owner.req('POST', `/orgs/${orgA}/workspaces/${wsA}/media`, mp.body, { 'content-type': mp.contentType });
    expect(up.statusCode, up.body).toBe(200);
    const src = up.json().asset;

    expect((await owner.post(`/orgs/${orgA}/workspaces/${wsA}/video/edit`, { mediaId: '00000000-0000-4000-8000-000000000000' })).statusCode).toBe(404);
    const started = await owner.post(`/orgs/${orgA}/workspaces/${wsA}/video/edit`, { mediaId: src.id, trim: { start: 0.5, end: 3 }, frame: '1:1', fit: 'blur', title: { text: 'Test title', seconds: 1 }, fade: true, speed: 1.25 });
    expect(started.statusCode, started.body).toBe(200);
    const job = await waitJob(started.json().jobId);
    expect(job.status, job.error).toBe('done');
    expect(job.result.video).toMatchObject({ kind: 'video', origin: 'edit', width: 1080, height: 1080 });
    expect(job.result.seconds).toBeCloseTo(2, 0);
    const list = (await owner.get(`/orgs/${orgA}/workspaces/${wsA}/media?kind=video`)).json().assets.map((a: any) => a.id);
    expect(list).toEqual(expect.arrayContaining([src.id, job.result.video.id])); // the original is kept

    // A picture for the assistant to look at
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1600x900', '-frames:v', '1', join(dir, 'still.png')]);
    const imp = multipart({ license: 'Own footage' }, { name: 'still.png', type: 'image/png', data: readFileSync(join(dir, 'still.png')) });
    const anImage = (await owner.req('POST', `/orgs/${orgA}/workspaces/${wsA}/media`, imp.body, { 'content-type': imp.contentType })).json().asset;
    const pic = await owner.post(`/orgs/${orgA}/workspaces/${wsA}/image/look`, { mediaId: anImage.id });
    expect(pic.statusCode, pic.body).toBe(200);
    expect(Buffer.from(pic.json().picture, 'base64').subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    expect((await owner.post(`/orgs/${orgA}/workspaces/${wsA}/image/look`, { mediaId: src.id })).statusCode).toBe(400); // a video is not a picture

    // A look for the assistant: size, length and one picture of labelled stills
    const look = (await owner.post(`/orgs/${orgA}/workspaces/${wsA}/video/look`, { mediaId: src.id, pictures: 4 })).json();
    expect(look).toMatchObject({ duration: 4, width: 640, height: 360, hasSound: true });
    expect(look.times).toHaveLength(4);
    expect(Buffer.from(look.sheet, 'base64').subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff])); // a JPEG

    // Many cuts, words on screen, colour, zoom, own caption lines and end text in one edit
    const rich = await owner.post(`/orgs/${orgA}/workspaces/${wsA}/video/edit`, {
      mediaId: src.id, cut: [{ start: 0, end: 1 }, { start: 2.5, end: 3 }], frame: '9:16', fit: 'crop', zoom: { amount: 1.5 }, color: { look: 'warm', contrast: 1.1 }, cleanSound: true, sharpen: true,
      texts: [{ text: 'Tip 1', start: 0, end: 1 }], endText: { text: 'Follow', seconds: 1 }, captions: { position: 'middle', lines: [{ start: 1, end: 2, text: 'Hello' }] },
    });
    expect(rich.statusCode, rich.body).toBe(200);
    const rj = await waitJob(rich.json().jobId);
    expect(rj.status, rj.error).toBe('done');
    expect(rj.result.video).toMatchObject({ width: 1080, height: 1920 });
    expect(rj.result.seconds).toBeCloseTo(2.5, 0);
    expect(rj.result.captions).toBeTruthy(); // the caption lines were saved as a file too
    expect((await owner.post(`/orgs/${orgA}/workspaces/${wsA}/video/edit`, { mediaId: src.id, texts: [{ text: 'x', color: 'red' }] })).statusCode).toBe(400);

    const voices = (await owner.get(`/orgs/${orgA}/voice/voices`)).json();
    expect(voices.cloning).toBe(false);
    if (voices.voices.length) {
      const v = await owner.post(`/orgs/${orgA}/workspaces/${wsA}/voice`, { text: 'Hello from Orbit.', voice: voices.voices[0].id });
      const vj = await waitJob(v.json().jobId);
      expect(vj.status, vj.error).toBe('done');
      expect(vj.result.audio).toMatchObject({ kind: 'audio', mime: 'audio/mp4' });
      expect((await owner.post(`/orgs/${orgA}/workspaces/${wsA}/voice`, { text: 'x', voice: 'No Such Voice' })).statusCode).toBe(400);
    }
  }, 120_000);
});
