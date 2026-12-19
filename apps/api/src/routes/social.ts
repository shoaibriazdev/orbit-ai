import { createHash, randomBytes } from 'node:crypto';
import { ConnectError, connector, googleToken, protect, readScope, saveAccounts, socialApp, youtubeApp, type FoundAccount, type SocialTokens } from '@aisos/db';
import { z } from 'zod';
import { appOf, blockedHere, home, loginOf, returnAddress, returnAddresses } from '../lib/oauth';
import { Redis } from 'ioredis';
import { redisConnection } from '../lib/queues';
import { requireUser } from '../lib/auth';
import type { FastifyInstance } from 'fastify';
import { isSocialProvider, openPlatform, sealPlatform, SOCIAL_APP_SETUP, SOCIAL_PROVIDER_INFO, SOCIAL_PROVIDERS } from '@aisos/core';
import { withGlobal, writeAudit } from '@aisos/db';
import { HttpError, notFound } from '../lib/errors';
import { getWorkspace, orgAccess, parseUuid, tenant } from '../lib/tenancy';

function mapAccount(a: any) {
  return {
    id: a.id, provider: a.provider, externalId: a.external_id, displayName: a.display_name, scopes: a.scopes,
    expiresAt: a.expires_at, capabilities: a.capabilities, status: a.status, statusMessage: a.status_message,
    createdAt: a.created_at, updatedAt: a.updated_at,
  };
}

export async function socialRoutes(app: FastifyInstance) {
  // Per-company view: platform catalogue, whether the platform OAuth app is configured, and connected accounts.
  app.get('/orgs/:orgId/workspaces/:wsId/social', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'workspace.read');
    const configured = await withGlobal(async (db) => {
      const r = await db.query("select key from platform_settings where key like 'oauth.%' and secret_enc is not null and (value->>'clientId') is not null");
      return new Set(r.rows.map((x) => String(x.key).slice('oauth.'.length)));
    });
    return tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const accounts = (await db.query('select * from social_accounts where workspace_id = $1 order by created_at', [ws.id])).rows;
      return {
        providers: SOCIAL_PROVIDERS.map((id) => ({
          ...SOCIAL_PROVIDER_INFO[id],
          platformAppConfigured: configured.has(appOf(id)),
          app: appOf(id), login: loginOf(id), setup: SOCIAL_APP_SETUP[appOf(id)], returnAddresses: returnAddresses(appOf(id)), blocked: blockedHere(id),
          accounts: accounts.filter((a) => a.provider === id).map(mapAccount),
        })),
      };
    });
  });

  const redis = new Redis({...redisConnection(),lazyConnect:true,maxRetriesPerRequest:1});
  app.addHook('onClose', async () => redis.disconnect());
  const callback = new URL(returnAddress('youtube'));
  const digest = (s: string) => createHash('sha256').update(s).digest('base64url');
  const stateKey = (session: string, state: string) => 'yt:oauth:' + digest(session + ':' + state);

  app.get('/oauth/youtube/callback', async (req, reply) => {
    reply.header('Cache-Control','no-store').header('Referrer-Policy','no-referrer');
    const user = requireUser(req);
    const { state, code } = req.query as Record<string,string>;
    if (typeof state !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(state)) throw new HttpError(400,'STATE','Invalid state');
    const raw = await redis.call('GETDEL',stateKey(user.sessionId,state));
    if (typeof raw !== 'string') throw new HttpError(400,'STATE','Expired or used connection request');
    const {orgId, wsId, verifier, clientId} = JSON.parse(raw);
    const ctx = await orgAccess(req,orgId,'social.manage');
    const fail = () => reply.redirect('/accounts?youtube=failed');
    const client = await withGlobal(youtubeApp);
    if (!client || client.client_id !== clientId || typeof code !== 'string' || !code) return fail();
    try {
      const t = await googleToken({...client, grant_type:'authorization_code', code, code_verifier:verifier, redirect_uri:callback.href});
      if (!t?.refresh || !t.scopes?.includes(readScope)) return fail();
      const counter = 'yt:channels:list:' + digest(clientId) + ':' + new Date().toISOString().slice(0,10);
      await redis.multi().incr(counter).expire(counter,172800).exec();
      const res = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
        headers:{ Authorization:'Bearer ' + t.access }, redirect:'error', signal:AbortSignal.timeout(10000),
      });
      if (!res.ok) return fail();
      const {items} = await res.json() as {items?: {id:string, snippet:{title:string}}[]};
      if (items?.length !== 1 || !items[0].id) return fail();
      const channel = items[0];
      const refreshToken = t.refresh;
      await tenant(ctx,async db => {
        await getWorkspace(db,wsId);
        const dek = (await db.query('select dek_wrapped from orgs where id=$1',[orgId])).rows[0].dek_wrapped;
        const tokens = protect(dek,wsId,channel.id,t.access,refreshToken);
        const result = await db.query(`insert into social_accounts
          (org_id,workspace_id,provider,external_id,display_name,scopes,token_enc,refresh_enc,expires_at,connected_by,capabilities)
          values ($1,$2,'youtube',$3,$4,$5,$6,$7,$8,$9,'{"readChannel":true,"publishVideo":false,"replyComments":false}')
          on conflict (workspace_id,provider,external_id) do update set
            display_name=excluded.display_name, scopes=excluded.scopes, token_enc=excluded.token_enc,
            refresh_enc=excluded.refresh_enc, expires_at=excluded.expires_at, connected_by=excluded.connected_by,
            capabilities=excluded.capabilities, status='connected', status_message=null, updated_at=now() returning id`,
          [orgId,wsId,channel.id,channel.snippet.title,t.scopes,...tokens,t.expires,user.id]);
        await writeAudit(db,{orgId,actorType:'user',actorId:user.id,action:'social.connected',targetType:'social_account',
          targetId:result.rows[0].id,data:{provider:'youtube',wsId},ip:req.ip});
      });
      return reply.redirect('/accounts?youtube=connected');
    } catch { return fail(); }
  });

  // Every other platform: the person logged in there and comes back with a one-time code.
  const pickKey = (session: string, id: string) => 'social:pick:' + digest(session + ':' + id);
  app.get('/oauth/:provider/callback', async (req, reply) => {
    reply.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer');
    const provider = String((req.params as any).provider);
    if (!isSocialProvider(provider) || !connector(provider)) throw notFound('Platform');
    const q = req.query as Record<string, string>;
    // X comes back to 127.0.0.1, where this browser has no Orbit login. Go on at the usual address, once.
    if (!req.auth && provider === 'x' && q.hop !== '1') return reply.redirect(home(`/api/oauth/x/callback?${new URLSearchParams({ ...q, hop: '1' })}`));
    const user = requireUser(req);
    if (typeof q.state !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(q.state)) throw new HttpError(400, 'STATE', 'Invalid state');
    const raw = await redis.call('GETDEL', stateKey(user.sessionId, q.state));
    if (typeof raw !== 'string') throw new HttpError(400, 'STATE', 'This connection request is too old or was already used. Start again.');
    const s = JSON.parse(raw);
    if (s.provider !== provider) throw new HttpError(400, 'STATE', 'Invalid state');
    const ctx = await orgAccess(req, s.orgId, 'social.manage');
    const back = (p: Record<string, string>) => reply.redirect(home(`/accounts?${new URLSearchParams({ platform: provider, company: s.wsId, ...p })}`));
    if (q.error) return back({ connect: 'failed', why: /denied|cancel/i.test(q.error) ? 'cancelled' : 'app' });
    try {
      const keys = await withGlobal((db) => socialApp(db, provider));
      if (!keys || keys.id !== s.clientId || typeof q.code !== 'string' || !q.code) throw new ConnectError('app');
      const c = connector(provider)!;
      const t = await c.exchange(keys, returnAddress(provider), q.code, s.verifier);
      const found = await c.accounts(t);
      if (!found.length) throw new ConnectError('empty');
      // Several Pages or places: the person says which belong to this company, so companies never mix.
      if (found.filter((f) => f.provider === provider).length > 1) {
        const pick = randomBytes(24).toString('base64url');
        await redis.set(pickKey(user.sessionId, pick), sealPlatform(JSON.stringify({ orgId: s.orgId, wsId: s.wsId, t, found }), `social:pick:${pick}`), 'EX', 900);
        return back({ connect: 'choose', pick });
      }
      await tenant(ctx, async (db) => {
        await getWorkspace(db, s.wsId);
        await saveAccounts(db, { orgId: s.orgId, wsId: s.wsId, userId: user.id, ip: req.ip, tokens: t, accounts: found });
      });
      return back({ connect: 'done', count: String(found.length) });
    } catch (e) {
      const why = e instanceof ConnectError ? e.problem : 'unavailable';
      req.log.warn({ provider, why, code: e instanceof ConnectError ? e.message : 'internal' }, 'social connection failed');
      return back({ connect: 'failed', why });
    }
  });

  const openPick = (raw: unknown, id: string, orgId: string, wsId: string) => {
    if (typeof raw !== 'string') throw new HttpError(410, 'EXPIRED', 'This list is too old. Connect again.');
    const p = JSON.parse(openPlatform(raw, `social:pick:${id}`)) as { orgId: string; wsId: string; t: SocialTokens; found: FoundAccount[] };
    if (p.orgId !== orgId || p.wsId !== wsId) throw notFound('List');
    return p;
  };
  const key = (f: FoundAccount) => `${f.provider}:${f.externalId}`;
  app.get('/orgs/:orgId/workspaces/:wsId/social/pick/:pick', async (req) => {
    const { orgId, wsId, pick } = req.params as Record<string, string>;
    const ctx = await orgAccess(req, orgId, 'social.manage');
    const p = openPick(await redis.get(pickKey(ctx.user.sessionId, pick)), pick, orgId, wsId);
    return { accounts: p.found.map((f) => ({ key: key(f), provider: f.provider, name: f.name })) };
  });
  app.post('/orgs/:orgId/workspaces/:wsId/social/pick/:pick', async (req) => {
    const { orgId, wsId, pick } = req.params as Record<string, string>;
    const ctx = await orgAccess(req, orgId, 'social.manage');
    const { keys } = z.object({ keys: z.array(z.string().max(300)).min(1).max(200) }).parse(req.body);
    const p = openPick(await redis.call('GETDEL', pickKey(ctx.user.sessionId, pick)), pick, orgId, wsId);
    const accounts = p.found.filter((f) => keys.includes(key(f)));
    if (!accounts.length) throw new HttpError(400, 'EMPTY', 'Choose at least one account');
    await tenant(ctx, async (db) => {
      await getWorkspace(db, wsId);
      await saveAccounts(db, { orgId, wsId, userId: ctx.user.id, ip: req.ip, accounts, tokens: { ...p.t, expires: p.t.expires && new Date(p.t.expires) } });
    });
    return { connected: accounts.length };
  });

  app.post('/orgs/:orgId/workspaces/:wsId/social/:provider/connect', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'social.manage');
    const provider = String((req.params as any).provider);
    if (!isSocialProvider(provider)) throw notFound('Platform');
    if (provider === 'youtube') {
      const ws = await tenant(ctx,db => getWorkspace(db,(req.params as any).wsId));
      const client = await withGlobal(youtubeApp);
      if (!client) throw new HttpError(409,'CONFIG','Configure YouTube in Integrations first');
      const state = randomBytes(32).toString('base64url');
      const verifier = randomBytes(48).toString('base64url');
      await redis.set(stateKey(ctx.user.sessionId,state), JSON.stringify({
        orgId:ctx.orgId,wsId:ws.id,verifier,clientId:client.client_id,
      }), 'EX', 600);
      const params = new URLSearchParams({
        client_id:client.client_id,redirect_uri:callback.href,response_type:'code',scope:readScope,
        access_type:'offline',prompt:'consent',state,code_challenge:digest(verifier),code_challenge_method:'S256',
      });
      return {url:'https://accounts.google.com/o/oauth2/v2/auth?' + params};
    }
    const login = loginOf(provider), blocked = blockedHere(provider);
    if (blocked) throw new HttpError(409, 'ADDRESS', blocked);
    const ws = await tenant(ctx, (db) => getWorkspace(db, (req.params as any).wsId));
    const keys = await withGlobal((db) => socialApp(db, login));
    if (!keys) throw new HttpError(409, 'CONFIG', `Set up ${SOCIAL_PROVIDER_INFO[login].name} once before you connect`);
    const state = randomBytes(32).toString('base64url'), verifier = randomBytes(48).toString('base64url');
    await redis.set(stateKey(ctx.user.sessionId, state), JSON.stringify({ provider: login, orgId: ctx.orgId, wsId: ws.id, verifier, clientId: keys.id }), 'EX', 600);
    return { url: connector(login)!.authorize(keys, returnAddress(login), state, verifier) };
  });

  // Disconnect: tokens are wiped (not just hidden); the account row stays for history.
  app.post('/orgs/:orgId/workspaces/:wsId/social/accounts/:accountId/disconnect', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'social.manage');
    return tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const id = parseUuid((req.params as any).accountId, 'Account');
      const r = await db.query(
        `update social_accounts set status = 'disconnected', capabilities='{}', scopes='{}', token_enc = null, refresh_enc = null, expires_at = null,
           status_message = 'Disconnected by user', updated_at = now() where id = $1 and workspace_id = $2 returning *`,
        [id, ws.id],
      );
      if (!r.rows[0]) throw notFound('Account');
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'social.disconnected', targetType: 'social_account', targetId: id, data: { provider: r.rows[0].provider }, ip: req.ip });
      return { account: mapAccount(r.rows[0]) };
    });
  });
}
