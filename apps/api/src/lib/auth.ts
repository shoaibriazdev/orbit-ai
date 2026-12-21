import type { FastifyReply, FastifyRequest } from 'fastify';
import { randomToken, sha256Hex } from '@aisos/core';
import { withGlobal } from '@aisos/db';
import { env } from '../env';
import { HttpError } from './errors';

export const SESSION_COOKIE = 'aisos_session';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  isPlatformAdmin: boolean;
  totpEnabled: boolean;
  sessionId: string;
  mfaPending: boolean;
  /** Set when the request came with a personal access token (Claude), not a browser session. */
  tokenId?: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthUser | null;
  }
}

export async function createSession(reply: FastifyReply, req: FastifyRequest, userId: string, mfaPending: boolean): Promise<void> {
  const token = randomToken(32);
  const days = mfaPending ? 0 : env().sessionDays;
  const expires = new Date(Date.now() + (mfaPending ? 10 * 60_000 : days * 86_400_000));
  await withGlobal((db) =>
    db.query(
      'insert into sessions (user_id, token_hash, mfa_pending, ip, user_agent, expires_at) values ($1,$2,$3,$4,$5,$6)',
      [userId, sha256Hex(token), mfaPending, req.ip, String(req.headers['user-agent'] ?? '').slice(0, 300), expires],
    ),
  );
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env().cookieSecure,
    path: '/',
    expires,
  });
}

export async function revokeSession(sessionId: string): Promise<void> {
  await withGlobal((db) => db.query('update sessions set revoked_at = now() where id = $1 and revoked_at is null', [sessionId]));
}

export const TOKEN_PREFIX = 'orb_';
const bearer = (req: FastifyRequest) => {
  const h = req.headers.authorization;
  return typeof h === 'string' && h.startsWith(`Bearer ${TOKEN_PREFIX}`) && h.length < 120 ? h.slice(7) : null;
};

/** A personal access token works like a session, but cannot reach sign-in, keys, team or platform settings. */
async function loadToken(req: FastifyRequest, token: string): Promise<void> {
  const row = await withGlobal(async (db) => {
    const r = await db.query(
      `select t.id as token_id, u.id, u.email, u.name, u.is_platform_admin, u.totp_enabled
         from api_tokens t join users u on u.id = t.user_id
        where t.token_hash = $1 and t.revoked_at is null and t.expires_at > now() and u.status = 'active'`,
      [sha256Hex(token)],
    );
    if (r.rows[0]) await db.query("update api_tokens set last_used_at = now() where id = $1 and (last_used_at is null or last_used_at < now() - interval '1 minute')", [r.rows[0].token_id]);
    return r.rows[0];
  });
  if (!row) throw new HttpError(401, 'UNAUTHENTICATED', 'This token is not valid. Make a new one in Orbit, Settings, Claude.');
  req.auth = { id: row.id, email: row.email, name: row.name, isPlatformAdmin: row.is_platform_admin, totpEnabled: row.totp_enabled, sessionId: `token:${row.token_id}`, mfaPending: false, tokenId: row.token_id };
}

const TOKEN_BLOCKED = [/^\/auth\//, /^\/platform\//, /^\/oauth\//, /^\/orgs\/[^/]+\/ai\/(providers|settings)/, /^\/orgs\/[^/]+\/members/, /^\/orgs\/[^/]+\/workspaces\/[^/]+\/social\//, /^\/orgs\/[^/]+\/autopilot/, /^\/orgs\/[^/]+\/claude-local\//];
/** Runs after loadSession. */
export async function tokenGuard(req: FastifyRequest): Promise<void> {
  if (!req.auth?.tokenId) return;
  const path = req.url.split('?')[0];
  if (TOKEN_BLOCKED.some((r) => r.test(path)) || (req.method === 'PATCH' && /^\/orgs\/[^/]+$/.test(path))) {
    throw new HttpError(403, 'TOKEN_NOT_ALLOWED', 'Claude cannot change sign-in, keys, team, connections or company settings. Do this in Orbit itself.');
  }
}

export async function loadSession(req: FastifyRequest): Promise<void> {
  req.auth = null;
  const t = bearer(req);
  if (t) return loadToken(req, t);
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token || token.length > 100) return;
  const row = await withGlobal(async (db) => {
    const r = await db.query(
      `select s.id as session_id, s.mfa_pending, u.id, u.email, u.name, u.is_platform_admin, u.totp_enabled
         from sessions s join users u on u.id = s.user_id
        where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now() and u.status = 'active'`,
      [sha256Hex(token)],
    );
    if (r.rows[0]) await db.query('update sessions set last_seen_at = now() where id = $1', [r.rows[0].session_id]);
    return r.rows[0];
  });
  if (!row) return;
  req.auth = {
    id: row.id,
    email: row.email,
    name: row.name,
    isPlatformAdmin: row.is_platform_admin,
    totpEnabled: row.totp_enabled,
    sessionId: row.session_id,
    mfaPending: row.mfa_pending,
  };
}

export function requireUser(req: FastifyRequest): AuthUser {
  if (!req.auth || req.auth.mfaPending) throw new HttpError(401, 'UNAUTHENTICATED', 'Please sign in');
  return req.auth;
}

export function requirePlatformAdmin(req: FastifyRequest): AuthUser {
  const u = requireUser(req);
  if (!u.isPlatformAdmin) throw new HttpError(403, 'FORBIDDEN', 'Platform administrator only');
  return u;
}

/**
 * CSRF defence: state-changing requests must carry a custom header. Browsers cannot send custom
 * headers cross-site without a CORS preflight, and this API enables no CORS. Signed media URLs are GET.
 */
export async function csrfGuard(req: FastifyRequest): Promise<void> {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  // Browsers never add this header by themselves, so a token cannot be used for cross-site requests.
  if (bearer(req) && !req.headers.cookie) return;
  if (req.headers['x-aisos-csrf'] !== '1') {
    throw new HttpError(403, 'CSRF', 'Missing CSRF header');
  }
}
