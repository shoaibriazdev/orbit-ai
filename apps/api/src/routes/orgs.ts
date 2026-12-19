import type { FastifyInstance } from 'fastify';
import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { canAssignRole, hashPassword, newWrappedDek, ROLES } from '@aisos/core';
import { verifyAuditChain, withGlobal, withTenant, writeAudit, type Db } from '@aisos/db';
import { requireUser } from '../lib/auth';
import { badRequest, forbidden, notFound } from '../lib/errors';
import { orgAccess, parseUuid, tenant } from '../lib/tenancy';

async function checkCompanies(db: Db, ids: string[] | null) {
  if (!ids) return;
  const n = (await db.query('select count(*)::int n from workspaces where id = any($1)', [ids])).rows[0].n;
  if (n !== new Set(ids).size) throw notFound('Company');
}

export async function orgRoutes(app: FastifyInstance) {
  app.get('/orgs', async (req) => {
    const u = requireUser(req);
    const rows = await withGlobal(async (db) => (await db.query('select * from user_orgs($1)', [u.id])).rows);
    return { orgs: rows.map((o) => ({ id: o.org_id, name: o.org_name, role: o.role, autopilotStopped: o.autopilot_stopped })) };
  });

  // Any signed-in user can create an organization (e.g. an agency); they become its owner.
  app.post('/orgs', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const u = requireUser(req);
    const body = z.object({ name: z.string().trim().min(1).max(120) }).parse(req.body);
    const orgId = randomUUID();
    await withTenant(orgId, async (db) => {
      await db.query('insert into orgs (id, name, dek_wrapped) values ($1,$2,$3)', [orgId, body.name, newWrappedDek()]);
      await db.query("insert into memberships (org_id, user_id, role) values ($1,$2,'owner')", [orgId, u.id]);
      await writeAudit(db, { orgId, actorType: 'user', actorId: u.id, action: 'org.created', targetType: 'org', targetId: orgId, data: body, ip: req.ip });
    });
    return { org: { id: orgId, name: body.name, role: 'owner' } };
  });

  app.get('/orgs/:orgId', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'org.read');
    const org = await tenant(ctx, async (db) => (await db.query('select id, name, autopilot_stopped, autopilot_stopped_reason, free_mode, publishing_enabled, monthly_ai_budget_usd::float, created_at from orgs where id = $1', [ctx.orgId])).rows[0]);
    return { org, role: ctx.role, permissions: ctx.permissions, workspaceIds: ctx.workspaceIds };
  });

  app.patch('/orgs/:orgId', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'org.members.manage');
    const body = z.object({ name: z.string().trim().min(1).max(120) }).parse(req.body);
    await tenant(ctx, async (db) => {
      await db.query('update orgs set name = $2 where id = $1', [ctx.orgId, body.name]);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'org.renamed', targetType: 'org', targetId: ctx.orgId, data: body, ip: req.ip });
    });
    return { ok: true };
  });

  // Dashboard overview: real counts only.
  app.get('/orgs/:orgId/overview', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'org.read');
    const counts = await tenant(ctx, async (db) => {
      const q = async (sql: string) => Number((await db.query(`${sql} and ($1::uuid[] is null or ${sql.includes('from workspaces') ? 'id' : 'workspace_id'} = any($1))`, [ctx.workspaceIds])).rows[0].n);
      return {
        companies: await q("select count(*) n from workspaces where status = 'active'"),
        knowledgeItems: await q("select count(*) n from kb_items where status = 'active'"),
        verifiedKnowledgeItems: await q("select count(*) n from kb_items where status = 'active' and verified"),
        mediaAssets: await q("select count(*) n from media_assets where status = 'active'"),
        aiProviders: await q('select count(*) n from ai_providers where enabled and archived_at is null'),
        connectedAccounts: await q("select count(*) n from social_accounts where status = 'connected'"),
        accountsNeedingReconnect: await q("select count(*) n from social_accounts where status = 'needs_reconnect'"),
        aiCostThisMonthUsd: Number(await q("select coalesce(sum(cost_usd),0) n from ai_usage where created_at >= date_trunc('month', now())")),
        aiTokensThisMonth: Number(await q("select coalesce(sum(input_tokens + output_tokens),0) n from ai_usage where created_at >= date_trunc('month', now())")),
      };
    });
    const globalStop = await withGlobal(async (db) => (await db.query("select value from platform_settings where key = 'autopilot'")).rows[0]?.value?.stopped === true);
    return { counts, autopilot: { orgStopped: ctx.autopilotStopped, globalStopped: globalStop } };
  });

  // --- Members ---
  app.get('/orgs/:orgId/members', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'org.read');
    const rows = await tenant(ctx, async (db) =>
      (
        await db.query(
          `select m.user_id, m.role, m.status, m.workspace_ids, m.created_at, u.email, u.name, u.totp_enabled
             from memberships m join users u on u.id = m.user_id where ($1::uuid[] is null or m.user_id = $2) order by m.created_at`,
          [ctx.workspaceIds, ctx.user.id], // people limited to some companies do not see the whole team
        )
      ).rows,
    );
    return { members: rows };
  });

  app.post('/orgs/:orgId/members', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'org.members.manage');
    const body = z
      .object({ email: z.string().trim().toLowerCase().email(), name: z.string().trim().min(1).max(120), role: z.enum(ROLES), workspaceIds: z.array(z.string().uuid()).min(1).max(200).nullable().default(null) })
      .parse(req.body);
    if (body.role === 'client' && !body.workspaceIds) throw badRequest('Choose which companies this client may see');
    if (!canAssignRole(ctx.role, body.role)) throw forbidden('You cannot assign this role');
    // Existing users are added directly; new users get a one-time temporary password shown once.
    let tempPassword: string | null = null;
    const userId = await withGlobal(async (db) => {
      const existing = await db.query('select id from users where lower(email) = $1', [body.email]);
      if (existing.rows[0]) return existing.rows[0].id as string;
      tempPassword = `${randomBytes(9).toString('base64url')}A1`;
      const r = await db.query('insert into users (email, name, password_hash) values ($1,$2,$3) returning id', [
        body.email,
        body.name,
        await hashPassword(tempPassword),
      ]);
      return r.rows[0].id as string;
    });
    await tenant(ctx, async (db) => {
      await checkCompanies(db, body.workspaceIds);
      const cur = (await db.query('select role from memberships where user_id = $1', [userId])).rows[0];
      if (cur && (userId === ctx.user.id || !canAssignRole(ctx.role, cur.role))) throw forbidden('You cannot change this member');
      const r = await db.query(
        `insert into memberships (org_id, user_id, role, workspace_ids) values ($1,$2,$3,$4)
         on conflict (org_id, user_id) do update set role = excluded.role, workspace_ids = excluded.workspace_ids, status = 'active'
         returning user_id`,
        [ctx.orgId, userId, body.role, body.role === 'owner' ? null : body.workspaceIds],
      );
      if (!r.rows[0]) throw badRequest('Could not add member');
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'member.added', targetType: 'user', targetId: userId, data: { role: body.role, email: body.email }, ip: req.ip });
    });
    return { ok: true, userId, tempPassword };
  });

  app.patch('/orgs/:orgId/members/:userId', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'org.members.manage');
    const userId = parseUuid((req.params as any).userId, 'Member');
    const body = z.object({ role: z.enum(ROLES).optional(), status: z.enum(['active', 'removed']).optional(), workspaceIds: z.array(z.string().uuid()).min(1).max(200).nullable().optional() }).parse(req.body);
    if (userId === ctx.user.id) throw badRequest('You cannot change your own membership');
    await tenant(ctx, async (db) => {
      const cur = (await db.query('select role from memberships where user_id = $1', [userId])).rows[0];
      if (!cur) throw notFound('Member');
      if (!canAssignRole(ctx.role, cur.role) || (body.role && !canAssignRole(ctx.role, body.role))) throw forbidden('You cannot change this member');
      if (body.workspaceIds) await checkCompanies(db, body.workspaceIds);
      await db.query('update memberships set role = coalesce($2, role), status = coalesce($3, status), workspace_ids = case when $4 then $5::uuid[] else workspace_ids end where user_id = $1', [userId, body.role ?? null, body.status ?? null, body.workspaceIds !== undefined, body.workspaceIds ?? null]);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'member.updated', targetType: 'user', targetId: userId, data: body, ip: req.ip });
    });
    return { ok: true };
  });

  // --- Emergency stop (organization level) ---
  app.post('/orgs/:orgId/autopilot', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'autopilot.control');
    const body = z.object({ stopped: z.boolean(), reason: z.string().trim().max(300).optional() }).parse(req.body);
    await tenant(ctx, async (db) => {
      await db.query('update orgs set autopilot_stopped = $2, autopilot_stopped_reason = $3 where id = $1', [ctx.orgId, body.stopped, body.stopped ? body.reason ?? null : null]);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: body.stopped ? 'autopilot.stopped' : 'autopilot.resumed', targetType: 'org', targetId: ctx.orgId, data: { reason: body.reason ?? null }, ip: req.ip });
    });
    return { ok: true, stopped: body.stopped };
  });

  // --- Audit / activity log ---
  app.get('/orgs/:orgId/audit', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'audit.read');
    const q = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50), before: z.coerce.number().int().optional() }).parse(req.query);
    const rows = await tenant(ctx, async (db) =>
      (
        await db.query(
          `select a.id, a.actor_type, a.actor_id, a.action, a.target_type, a.target_id, a.data, a.ip, a.created_at, u.name as actor_name
             from audit_log a left join users u on a.actor_type = 'user' and u.id::text = a.actor_id
            where ($1::bigint is null or a.id < $1) order by a.id desc limit $2`,
          [q.before ?? null, q.limit],
        )
      ).rows,
    );
    return { entries: rows };
  });

  app.get('/orgs/:orgId/audit/verify', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'audit.read');
    return tenant(ctx, (db) => verifyAuditChain(db, ctx.orgId));
  });

  app.get('/orgs/:orgId/jobs', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'org.read');
    const rows = await tenant(ctx, async (db) => (await db.query('select * from job_runs where ($1::uuid[] is null or workspace_id = any($1)) order by created_at desc limit 50', [ctx.workspaceIds])).rows);
    return { jobs: rows };
  });
}
