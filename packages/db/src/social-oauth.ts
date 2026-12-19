import { createHash } from 'node:crypto';
import { openForOrg, openPlatform, sealForOrg, type SocialProviderId } from '@aisos/core';
import type { Db } from './pool';
import { writeAudit } from './audit';

/**
 * Official "Log in and allow" connections. Endpoints checked against each platform's own documentation in December 2026.
 * Only permissions that identify the account are requested. Publishing permissions are added when publishing is built.
 * YouTube has its own file (youtube.ts).
 */

/** Why a connection failed. The screen turns each code into one clear sentence. */
export type ConnectProblem = 'cancelled' | 'app' | 'empty' | 'approval' | 'unavailable';
export class ConnectError extends Error {
  constructor(public problem: ConnectProblem, detail = '') { super(detail || problem); }
}

export interface SocialTokens { access: string; refresh: string | null; expires: Date | null; scopes: string[] }
export interface FoundAccount { provider: SocialProviderId; externalId: string; name: string; token?: string }
interface AppKeys { id: string; secret: string }

interface Connector {
  scopes: string[];
  /** Refresh this long before the access runs out. */
  margin: number;
  authorize(app: AppKeys, redirect: string, state: string, verifier: string): string;
  exchange(app: AppKeys, redirect: string, code: string, verifier: string): Promise<SocialTokens>;
  accounts(t: SocialTokens): Promise<FoundAccount[]>;
  refresh?(app: AppKeys, refresh: string, access: string): Promise<SocialTokens>;
}

const MINUTE = 60_000, DAY = 86_400_000;
const GRAPH = 'https://graph.facebook.com/v27.0';

// Browser tests point every platform at a local stand-in. Only an address on this computer is accepted.
const stand = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.SOCIAL_TEST_ORIGIN ?? '') ? process.env.SOCIAL_TEST_ORIGIN! : null;
const at = (url: string) => (stand ? `${stand}/${url.replace('https://', '')}` : url);

async function call(url: string, init: RequestInit = {}): Promise<any> {
  let res: Response, body: any;
  try {
    res = await fetch(at(url), { ...init, redirect: 'error', signal: AbortSignal.timeout(15_000) });
    body = await res.json().catch(() => ({}));
  } catch { throw new ConnectError('unavailable'); }
  if (res.ok && !(typeof body.error === 'string' && body.error !== 'ok')) return body;
  // Error codes only. Platform messages can repeat tokens, so they are never passed on.
  const code = typeof body.error === 'string' ? body.error : String(body.error?.status ?? body.error?.code ?? res.status);
  if (res.status >= 500) throw new ConnectError('unavailable', code);
  if (res.status === 403 || res.status === 429) throw new ConnectError('approval', code);
  throw new ConnectError('app', code);
}
const get = (url: string, token: string) => call(url, { headers: { authorization: `Bearer ${token}` } });
const form = (url: string, data: Record<string, string>, basic?: AppKeys) => call(url, {
  method: 'POST', body: new URLSearchParams(data),
  headers: basic ? { authorization: `Basic ${Buffer.from(`${encodeURIComponent(basic.id)}:${encodeURIComponent(basic.secret)}`).toString('base64')}` } : {},
});
function tokens(j: any, scopes: string[], oldRefresh: string | null = null): SocialTokens {
  if (typeof j.access_token !== 'string' || !j.access_token) throw new ConnectError('app', 'no token');
  return {
    access: j.access_token, refresh: typeof j.refresh_token === 'string' ? j.refresh_token : oldRefresh,
    expires: Number(j.expires_in) > 0 ? new Date(Date.now() + Number(j.expires_in) * 1000) : null,
    scopes: typeof j.scope === 'string' ? j.scope.split(/[\s,]+/).filter(Boolean) : scopes,
  };
}
const link = (url: string, p: Record<string, string>) => `${at(url)}?${new URLSearchParams(p)}`;
const s256 = (v: string) => createHash('sha256').update(v).digest('base64url');

const META = ['pages_show_list', 'pages_read_engagement', 'instagram_basic'];
const BUSINESS = ['https://www.googleapis.com/auth/business.manage'];
const XS = ['tweet.read', 'users.read', 'offline.access'];
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token', X_TOKEN = 'https://api.x.com/2/oauth2/token';
const TIKTOK_TOKEN = 'https://open.tiktokapis.com/v2/oauth/token/', PIN_TOKEN = 'https://api.pinterest.com/v5/oauth/token';

const CONNECTORS: Partial<Record<SocialProviderId, Connector>> = {
  // One Facebook login gives the Pages and the Instagram account linked to each Page.
  facebook: {
    scopes: META, margin: 0,
    authorize: (a, redirect_uri, state) => link('https://www.facebook.com/v27.0/dialog/oauth', { client_id: a.id, redirect_uri, state, response_type: 'code', scope: META.join(',') }),
    async exchange(a, redirect_uri, code) {
      const short = tokens(await form(`${GRAPH}/oauth/access_token`, { client_id: a.id, client_secret: a.secret, redirect_uri, code }), META);
      return tokens(await form(`${GRAPH}/oauth/access_token`, { grant_type: 'fb_exchange_token', client_id: a.id, client_secret: a.secret, fb_exchange_token: short.access }), META);
    },
    async accounts(t) {
      const out: FoundAccount[] = [];
      let after = '';
      for (let page = 0; page < 10; page++) {
        const j = await get(`${GRAPH}/me/accounts?fields=id,name,access_token,instagram_business_account%7Bid,username%7D&limit=100${after && `&after=${encodeURIComponent(after)}`}`, t.access);
        for (const p of j.data ?? []) {
          if (!p.access_token) continue; // no access to this Page
          out.push({ provider: 'facebook', externalId: String(p.id), name: p.name, token: p.access_token });
          const ig = p.instagram_business_account;
          if (ig?.id) out.push({ provider: 'instagram', externalId: String(ig.id), name: ig.username ? `@${ig.username}` : `Instagram of ${p.name}`, token: p.access_token });
        }
        after = j.paging?.next ? j.paging.cursors?.after ?? '' : '';
        if (!after) break;
      }
      return out;
    },
  },
  threads: {
    scopes: ['threads_basic'], margin: 7 * DAY,
    authorize: (a, redirect_uri, state) => link('https://threads.com/oauth/authorize', { client_id: a.id, redirect_uri, state, response_type: 'code', scope: 'threads_basic' }),
    async exchange(a, redirect_uri, code) {
      const short = tokens(await form('https://graph.threads.com/oauth/access_token', { client_id: a.id, client_secret: a.secret, grant_type: 'authorization_code', redirect_uri, code }), ['threads_basic']);
      return tokens(await call(`https://graph.threads.com/access_token?${new URLSearchParams({ grant_type: 'th_exchange_token', client_secret: a.secret, access_token: short.access })}`), ['threads_basic']);
    },
    async accounts(t) {
      const j = await get('https://graph.threads.com/v1.0/me?fields=id,username', t.access);
      return j.id ? [{ provider: 'threads', externalId: String(j.id), name: `@${j.username ?? j.id}` }] : [];
    },
    refresh: async (_a, _r, access) => tokens(await call(`https://graph.threads.com/refresh_access_token?${new URLSearchParams({ grant_type: 'th_refresh_token', access_token: access })}`), ['threads_basic']),
  },
  linkedin: {
    scopes: ['openid', 'profile'], margin: 0,
    authorize: (a, redirect_uri, state) => link('https://www.linkedin.com/oauth/v2/authorization', { response_type: 'code', client_id: a.id, redirect_uri, state, scope: 'openid profile' }),
    exchange: async (a, redirect_uri, code) => tokens(await form('https://www.linkedin.com/oauth/v2/accessToken', { grant_type: 'authorization_code', code, client_id: a.id, client_secret: a.secret, redirect_uri }), ['openid', 'profile']),
    async accounts(t) {
      const j = await get('https://api.linkedin.com/v2/userinfo', t.access);
      return j.sub ? [{ provider: 'linkedin', externalId: String(j.sub), name: j.name ?? 'LinkedIn profile' }] : [];
    },
  },
  x: {
    scopes: XS, margin: 30 * MINUTE,
    authorize: (a, redirect_uri, state, v) => link('https://x.com/i/oauth2/authorize', { response_type: 'code', client_id: a.id, redirect_uri, state, scope: XS.join(' '), code_challenge: s256(v), code_challenge_method: 'S256' }),
    exchange: async (a, redirect_uri, code, code_verifier) => tokens(await form(X_TOKEN, { grant_type: 'authorization_code', code, redirect_uri, code_verifier }, a), XS),
    async accounts(t) {
      const j = (await get('https://api.x.com/2/users/me', t.access)).data;
      return j?.id ? [{ provider: 'x', externalId: String(j.id), name: `@${j.username}` }] : [];
    },
    refresh: async (a, r) => tokens(await form(X_TOKEN, { grant_type: 'refresh_token', refresh_token: r }, a), XS, r),
  },
  tiktok: {
    scopes: ['user.info.basic'], margin: 60 * MINUTE,
    // TikTok uses its own name for the client ID and a hex challenge (needed for addresses on this computer).
    authorize: (a, redirect_uri, state, v) => link('https://www.tiktok.com/v2/auth/authorize/', { client_key: a.id, response_type: 'code', scope: 'user.info.basic', redirect_uri, state, code_challenge: createHash('sha256').update(v).digest('hex'), code_challenge_method: 'S256' }),
    exchange: async (a, redirect_uri, code, code_verifier) => tokens(await form(TIKTOK_TOKEN, { client_key: a.id, client_secret: a.secret, code, grant_type: 'authorization_code', redirect_uri, code_verifier }), ['user.info.basic']),
    async accounts(t) {
      const u = (await get('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name', t.access)).data?.user;
      return u?.open_id ? [{ provider: 'tiktok', externalId: String(u.open_id), name: u.display_name ?? 'TikTok account' }] : [];
    },
    refresh: async (a, r) => tokens(await form(TIKTOK_TOKEN, { client_key: a.id, client_secret: a.secret, grant_type: 'refresh_token', refresh_token: r }), ['user.info.basic'], r),
  },
  pinterest: {
    scopes: ['user_accounts:read'], margin: 3 * DAY,
    authorize: (a, redirect_uri, state) => link('https://www.pinterest.com/oauth/', { client_id: a.id, redirect_uri, state, response_type: 'code', scope: 'user_accounts:read' }),
    exchange: async (a, redirect_uri, code) => tokens(await form(PIN_TOKEN, { grant_type: 'authorization_code', code, redirect_uri }, a), ['user_accounts:read']),
    async accounts(t) {
      const j = await get('https://api.pinterest.com/v5/user_account', t.access);
      return j.username ? [{ provider: 'pinterest', externalId: String(j.id ?? j.username), name: `@${j.username}` }] : [];
    },
    refresh: async (a, r) => tokens(await form(PIN_TOKEN, { grant_type: 'refresh_token', refresh_token: r }, a), ['user_accounts:read'], r),
  },
  google_business: {
    scopes: BUSINESS, margin: 15 * MINUTE,
    authorize: (a, redirect_uri, state, v) => link('https://accounts.google.com/o/oauth2/v2/auth', { client_id: a.id, redirect_uri, state, response_type: 'code', scope: BUSINESS[0], access_type: 'offline', prompt: 'consent', code_challenge: s256(v), code_challenge_method: 'S256' }),
    exchange: async (a, redirect_uri, code, code_verifier) => tokens(await form(GOOGLE_TOKEN, { client_id: a.id, client_secret: a.secret, grant_type: 'authorization_code', code, code_verifier, redirect_uri }), BUSINESS),
    async accounts(t) {
      const out: FoundAccount[] = [];
      for (const acc of (await get('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', t.access)).accounts ?? [])
        for (const l of (await get(`https://mybusinessbusinessinformation.googleapis.com/v1/${acc.name}/locations?readMask=name,title&pageSize=100`, t.access)).locations ?? [])
          out.push({ provider: 'google_business', externalId: String(l.name), name: l.title ?? l.name });
      return out;
    },
    refresh: async (a, r) => tokens(await form(GOOGLE_TOKEN, { client_id: a.id, client_secret: a.secret, grant_type: 'refresh_token', refresh_token: r }), BUSINESS, r),
  },
};

/** Instagram comes with the Facebook login. */
export const loginOf = (p: SocialProviderId): SocialProviderId => (p === 'instagram' ? 'facebook' : p);
/** Platforms that share one developer app: Google covers YouTube and Business Profile. */
export const appOf = (p: SocialProviderId): SocialProviderId => (p === 'google_business' ? 'youtube' : loginOf(p));
export const connector = (p: SocialProviderId) => CONNECTORS[loginOf(p)] ?? null;

export async function socialApp(db: Db, p: SocialProviderId): Promise<AppKeys | null> {
  const key = `oauth.${appOf(p)}`;
  const row = (await db.query('select value, secret_enc from platform_settings where key = $1', [key])).rows[0];
  return row?.secret_enc && row.value.clientId ? { id: String(row.value.clientId), secret: openPlatform(row.secret_enc, key) } : null;
}

const label = (provider: string, ws: string, id: string) => `${provider}:${ws}:${id}`;
const orgKey = async (db: Db, orgId: string) => (await db.query('select dek_wrapped from orgs where id = $1', [orgId])).rows[0].dek_wrapped as string;

/** Saves chosen accounts with encrypted access, or renews accounts that are already there. */
export async function saveAccounts(db: Db, o: { orgId: string; wsId: string; userId: string; ip: string; tokens: SocialTokens; accounts: FoundAccount[] }) {
  const dek = await orgKey(db, o.orgId);
  for (const a of o.accounts) {
    const key = label(a.provider, o.wsId, a.externalId);
    // A Page has its own access, which does not run out with the person's login.
    const access = sealForOrg(dek, a.token ?? o.tokens.access, `${key}:access`);
    const refresh = !a.token && o.tokens.refresh ? sealForOrg(dek, o.tokens.refresh, `${key}:refresh`) : null;
    const r = await db.query(
      `insert into social_accounts (org_id, workspace_id, provider, external_id, display_name, scopes, token_enc, refresh_enc, expires_at, connected_by, capabilities)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'{"readProfile":true,"publish":false}')
       on conflict (workspace_id, provider, external_id) do update set display_name = excluded.display_name, scopes = excluded.scopes, token_enc = excluded.token_enc,
         refresh_enc = excluded.refresh_enc, expires_at = excluded.expires_at, connected_by = excluded.connected_by, capabilities = excluded.capabilities,
         status = 'connected', status_message = null, updated_at = now() returning id`,
      [o.orgId, o.wsId, a.provider, a.externalId, a.name, o.tokens.scopes, access, refresh, a.token ? null : o.tokens.expires, o.userId],
    );
    await writeAudit(db, { orgId: o.orgId, actorType: 'user', actorId: o.userId, action: 'social.connected', targetType: 'social_account', targetId: r.rows[0].id, data: { provider: a.provider, wsId: o.wsId }, ip: o.ip });
  }
}

/** Renews access that is about to run out. Returns true when a person has to log in again. Throws when the platform is only briefly unavailable. */
export async function refreshSocial(db: Db, orgId: string, id: string): Promise<boolean> {
  const a = (await db.query("select * from social_accounts where id = $1 and status = 'connected' and expires_at is not null for update skip locked", [id])).rows[0];
  if (!a) return false;
  const c = connector(a.provider);
  const left = new Date(a.expires_at).getTime() - Date.now();
  if (c && left > c.margin) return false;
  const dek = await orgKey(db, orgId);
  const key = label(a.provider, a.workspace_id, a.external_id);
  const app = c?.refresh ? await socialApp(db, a.provider) : null;
  let fresh: SocialTokens | null = null;
  if (c?.refresh && app && a.token_enc && (a.refresh_enc || a.provider === 'threads')) {
    try {
      fresh = await c.refresh(app, a.refresh_enc ? openForOrg(dek, a.refresh_enc, `${key}:refresh`) : '', openForOrg(dek, a.token_enc, `${key}:access`));
    } catch (e) {
      if (!(e instanceof ConnectError) || e.problem !== 'app') throw e; // try again at the next check
    }
  }
  if (fresh) {
    await db.query('update social_accounts set token_enc = $2, refresh_enc = $3, expires_at = $4, updated_at = now() where id = $1',
      [id, sealForOrg(dek, fresh.access, `${key}:access`), fresh.refresh ? sealForOrg(dek, fresh.refresh, `${key}:refresh`) : null, fresh.expires]);
  } else {
    await db.query("update social_accounts set status = 'needs_reconnect', status_message = 'The login ran out. Connect it again.', token_enc = null, refresh_enc = null, capabilities = '{}', updated_at = now() where id = $1", [id]);
  }
  await writeAudit(db, { orgId, actorType: 'system', actorId: 'worker', action: fresh ? 'social.refreshed' : 'social.needs_reconnect', targetType: 'social_account', targetId: id, data: { provider: a.provider } });
  return !fresh;
}
