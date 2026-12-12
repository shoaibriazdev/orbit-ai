import { createHash, randomBytes } from 'node:crypto';
import { googleToken, protect, readScope, youtubeApp } from '@aisos/db';
import { Redis } from 'ioredis';
import { redisConnection } from '../lib/queues';
import { requireUser } from '../lib/auth';
import type { FastifyInstance } from 'fastify';
import { isSocialProvider, SOCIAL_PROVIDER_INFO, SOCIAL_PROVIDERS } from '@aisos/core';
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
          platformAppConfigured: configured.has(id),
          accounts: accounts.filter((a) => a.provider === id).map(mapAccount),
        })),
      };
    });
  });

  const redis = new Redis({...redisConnection(),lazyConnect:true,maxRetriesPerRequest:1});
  app.addHook('onClose', async () => redis.disconnect());
  const callback = new URL('/api/oauth/youtube/callback', process.env.PUBLIC_BASE_URL || 'http://localhost:3000');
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
    const info = SOCIAL_PROVIDER_INFO[provider];
    throw new HttpError(501, 'NOT_IMPLEMENTED', `${info.name} connection is not built yet (planned in ${info.milestone})`);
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
