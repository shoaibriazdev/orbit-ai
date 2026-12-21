import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  generateTotpSecret,
  hashPassword,
  newWrappedDek,
  openPlatform,
  otpauthUrl,
  passwordProblem,
  randomToken,
  sha256Hex,
  sealPlatform,
  verifyPassword,
  verifyTotp,
} from '@aisos/core';
import { withGlobal, withTenant, writeAudit } from '@aisos/db';
import { env } from '../env';
import { createSession, requireUser, revokeSession, SESSION_COOKIE, TOKEN_PREFIX } from '../lib/auth';
import { badRequest, HttpError } from '../lib/errors';

const email = z.string().trim().toLowerCase().email().max(200);

const setupBody = z.object({
  name: z.string().trim().min(1).max(120),
  email,
  password: z.string(),
  orgName: z.string().trim().min(1).max(120),
});

async function usersExist(): Promise<boolean> {
  return withGlobal(async (db) => (await db.query('select 1 from users limit 1')).rowCount! > 0);
}

export async function authRoutes(app: FastifyInstance) {
  app.get('/auth/setup-status', async () => ({ needsSetup: !(await usersExist()) }));

  // First-run setup: creates the platform administrator and their organization. Disabled afterwards.
  app.post('/auth/setup', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = setupBody.parse(req.body);
    const problem = passwordProblem(body.password);
    if (problem) throw badRequest(problem, 'WEAK_PASSWORD');
    const passwordHash = await hashPassword(body.password);
    const orgId = randomUUID();
    const userId = await withGlobal(async (db) => {
      await db.query('select pg_advisory_xact_lock(42001)');
      if ((await db.query('select 1 from users limit 1')).rowCount! > 0) {
        throw new HttpError(409, 'SETUP_DONE', 'Setup has already been completed');
      }
      const u = await db.query(
        'insert into users (email, name, password_hash, is_platform_admin) values ($1,$2,$3,true) returning id',
        [body.email, body.name, passwordHash],
      );
      return u.rows[0].id as string;
    });
    await withTenant(orgId, async (db) => {
      await db.query('insert into orgs (id, name, dek_wrapped) values ($1,$2,$3)', [orgId, body.orgName, newWrappedDek()]);
      await db.query("insert into memberships (org_id, user_id, role) values ($1,$2,'owner')", [orgId, userId]);
      await writeAudit(db, { orgId, actorType: 'user', actorId: userId, action: 'org.created', targetType: 'org', targetId: orgId, data: { name: body.orgName }, ip: req.ip });
    });
    await createSession(reply, req, userId, false);
    return { ok: true, orgId, requireAdmin2fa: env().requireAdmin2fa };
  });

  app.post('/auth/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = z.object({ email, password: z.string().max(200) }).parse(req.body);
    const user = await withGlobal(async (db) => (await db.query("select * from users where lower(email) = $1 and status = 'active'", [body.email])).rows[0]);
    // Always run a hash comparison to keep timing similar for unknown emails.
    const ok = user
      ? await verifyPassword(body.password, user.password_hash)
      : (await verifyPassword(body.password, 'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAA'), false);
    if (!user || !ok) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
    await createSession(reply, req, user.id, user.totp_enabled);
    return { ok: true, mfaRequired: user.totp_enabled };
  });

  app.post('/auth/login/mfa', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = z.object({ code: z.string().trim() }).parse(req.body);
    const a = req.auth;
    if (!a || !a.mfaPending) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in with your password first');
    const secretEnc = await withGlobal(async (db) => (await db.query('select totp_secret_enc from users where id = $1', [a.id])).rows[0]?.totp_secret_enc);
    if (!secretEnc || !verifyTotp(openPlatform(secretEnc, `totp:${a.id}`), body.code)) {
      throw new HttpError(401, 'INVALID_CODE', 'The code is not valid');
    }
    await revokeSession(a.sessionId);
    await createSession(reply, req, a.id, false);
    return { ok: true };
  });

  app.post('/auth/logout', async (req, reply) => {
    if (req.auth) await revokeSession(req.auth.sessionId);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/auth/me', async (req) => {
    const u = requireUser(req);
    const orgs = await withGlobal(async (db) => (await db.query('select * from user_orgs($1)', [u.id])).rows);
    return {
      requireAdmin2fa: env().requireAdmin2fa,
      user: { id: u.id, email: u.email, name: u.name, isPlatformAdmin: u.isPlatformAdmin, totpEnabled: u.totpEnabled },
      orgs: orgs.map((o) => ({ id: o.org_id, name: o.org_name, role: o.role, autopilotStopped: o.autopilot_stopped })),
    };
  });

  app.post('/auth/password', async (req) => {
    const u = requireUser(req);
    const body = z.object({ currentPassword: z.string(), newPassword: z.string() }).parse(req.body);
    const problem = passwordProblem(body.newPassword);
    if (problem) throw badRequest(problem, 'WEAK_PASSWORD');
    const row = await withGlobal(async (db) => (await db.query('select password_hash from users where id = $1', [u.id])).rows[0]);
    if (!(await verifyPassword(body.currentPassword, row.password_hash))) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect');
    const hash = await hashPassword(body.newPassword);
    await withGlobal(async (db) => {
      await db.query('update users set password_hash = $2, updated_at = now() where id = $1', [u.id, hash]);
      // Sign out every other session.
      await db.query('update sessions set revoked_at = now() where user_id = $1 and id <> $2 and revoked_at is null', [u.id, u.sessionId]);
      await db.query('update api_tokens set revoked_at = now() where user_id = $1 and revoked_at is null', [u.id]); // a new password also ends Claude's access
    });
    return { ok: true };
  });

  app.get('/auth/sessions', async (req) => {
    const u = requireUser(req);
    const rows = await withGlobal(async (db) =>
      (await db.query('select id, ip, user_agent, created_at, last_seen_at, expires_at from sessions where user_id = $1 and revoked_at is null and expires_at > now() and mfa_pending = false order by last_seen_at desc', [u.id])).rows,
    );
    return { sessions: rows.map((s) => ({ ...s, current: s.id === u.sessionId })) };
  });

  app.post('/auth/sessions/revoke-others', async (req) => {
    const u = requireUser(req);
    await withGlobal((db) => db.query('update sessions set revoked_at = now() where user_id = $1 and id <> $2 and revoked_at is null', [u.id, u.sessionId]));
    return { ok: true };
  });

  // --- Personal access tokens for Claude. Shown once, stored as a hash. ---
  app.get('/auth/tokens', async (req) => {
    const u = requireUser(req);
    const rows = await withGlobal(async (db) => (await db.query('select id, name, prefix, created_at, last_used_at, expires_at from api_tokens where user_id = $1 and revoked_at is null and expires_at > now() order by created_at desc', [u.id])).rows);
    return { tokens: rows.map((t) => ({ id: t.id, name: t.name, prefix: t.prefix, createdAt: t.created_at, lastUsedAt: t.last_used_at, expiresAt: t.expires_at })) };
  });
  app.post('/auth/tokens', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const u = requireUser(req);
    const b = z.object({ name: z.string().trim().min(1).max(80), days: z.number().int().min(1).max(365).default(90) }).parse(req.body);
    const token = TOKEN_PREFIX + randomToken(32);
    const row = await withGlobal(async (db) => {
      if ((await db.query('select count(*)::int n from api_tokens where user_id = $1 and revoked_at is null and expires_at > now()', [u.id])).rows[0].n >= 10) throw badRequest('You have 10 tokens. Remove one first.');
      return (await db.query("insert into api_tokens (user_id, name, token_hash, prefix, expires_at) values ($1,$2,$3,$4, now() + make_interval(days => $5)) returning id, expires_at", [u.id, b.name, sha256Hex(token), token.slice(0, 10), b.days])).rows[0];
    });
    req.log.info({ tokenId: row.id }, 'token created');
    return { id: row.id, token, expiresAt: row.expires_at };
  });
  app.post('/auth/tokens/:id/revoke', async (req) => {
    const u = requireUser(req);
    const id = z.string().uuid().parse((req.params as any).id);
    const r = await withGlobal((db) => db.query('update api_tokens set revoked_at = now() where id = $1 and user_id = $2 and revoked_at is null', [id, u.id]));
    if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Token not found');
    return { ok: true };
  });

  // --- Two-factor authentication (TOTP) ---
  app.post('/auth/2fa/setup', async (req) => {
    const u = requireUser(req);
    if (u.totpEnabled) throw badRequest('Two-factor authentication is already enabled');
    const secret = generateTotpSecret();
    await withGlobal((db) => db.query('update users set totp_secret_enc = $2 where id = $1', [u.id, sealPlatform(secret, `totp:${u.id}`)]));
    return { secret, otpauthUrl: otpauthUrl(secret, u.email) };
  });

  app.post('/auth/2fa/enable', async (req) => {
    const u = requireUser(req);
    const { code } = z.object({ code: z.string().trim() }).parse(req.body);
    const enc = await withGlobal(async (db) => (await db.query('select totp_secret_enc from users where id = $1', [u.id])).rows[0]?.totp_secret_enc);
    if (!enc) throw badRequest('Start the 2FA setup first');
    if (!verifyTotp(openPlatform(enc, `totp:${u.id}`), code)) throw new HttpError(400, 'INVALID_CODE', 'The code is not valid');
    await withGlobal((db) => db.query('update users set totp_enabled = true, updated_at = now() where id = $1', [u.id]));
    return { ok: true };
  });

  app.post('/auth/2fa/disable', async (req) => {
    const u = requireUser(req);
    const { code } = z.object({ code: z.string().trim() }).parse(req.body);
    const enc = await withGlobal(async (db) => (await db.query('select totp_secret_enc from users where id = $1', [u.id])).rows[0]?.totp_secret_enc);
    if (!enc || !verifyTotp(openPlatform(enc, `totp:${u.id}`), code)) throw new HttpError(400, 'INVALID_CODE', 'The code is not valid');
    await withGlobal((db) => db.query('update users set totp_enabled = false, totp_secret_enc = null, updated_at = now() where id = $1', [u.id]));
    return { ok: true };
  });
}
