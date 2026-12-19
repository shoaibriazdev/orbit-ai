import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { can, isRole, permissionsFor, type Permission, type Role } from '@aisos/core';
import { withGlobal, withTenant, type Db } from '@aisos/db';
import { env } from '../env';
import { requireUser, type AuthUser } from './auth';
import { forbidden, HttpError, notFound } from './errors';

export interface OrgContext {
  user: AuthUser;
  orgId: string;
  role: Role;
  autopilotStopped: boolean;
  /** Companies this member may see; null means all of them. */
  workspaceIds: string[] | null;
  freeMode: boolean;
  publishingEnabled: boolean;
  can: (p: Permission) => boolean;
  permissions: Permission[];
}

const uuid = z.string().uuid();

export function parseUuid(v: unknown, what = 'id'): string {
  const r = uuid.safeParse(v);
  if (!r.success) throw notFound(what);
  return r.data;
}

/** Resolve the caller's membership in an organization and check one permission. */
export async function orgAccess(req: FastifyRequest, orgIdRaw: unknown, permission: Permission): Promise<OrgContext> {
  const user = requireUser(req);
  const orgId = parseUuid(orgIdRaw, 'Organization');
  const row = await withGlobal(async (db) => {
    const r = await db.query('select * from user_orgs($1) where org_id = $2', [user.id, orgId]);
    return r.rows[0];
  });
  if (!row || !isRole(row.role)) throw notFound('Organization');
  const role = row.role as Role;
  if (env().requireAdmin2fa && (role === 'owner' || role === 'admin') && !user.totpEnabled) {
    throw new HttpError(403, 'MFA_REQUIRED', 'Owners and admins must enable two-factor authentication first');
  }
  const workspaceIds: string[] | null = role === 'owner' ? null : row.workspace_ids;
  const scoped = workspaceIds !== null;
  if (!can(role, permission, scoped)) throw forbidden();
  const ctx: OrgContext = {
    user, orgId, role, autopilotStopped: row.autopilot_stopped, workspaceIds, freeMode: row.free_mode, publishingEnabled: row.publishing_enabled,
    can: (p) => can(role, p, scoped), permissions: permissionsFor(role, scoped),
  };
  const wsId = (req.params as any)?.wsId;
  if (wsId !== undefined) assertCompany(ctx, wsId);
  return ctx;
}

/** Members limited to some companies get "not found" for every other company. */
export function assertCompany(ctx: Pick<OrgContext, 'workspaceIds'>, workspaceId: unknown): string {
  const id = parseUuid(workspaceId, 'Company');
  if (ctx.workspaceIds && !ctx.workspaceIds.includes(id)) throw notFound('Company');
  return id;
}

/** The companies a list may show: one requested company, or all the member may see (null = all). */
export function companyFilter(ctx: OrgContext, requested?: string | null): string[] | null {
  return requested ? [assertCompany(ctx, requested)] : ctx.workspaceIds;
}

/** Load a workspace inside the tenant transaction; RLS guarantees it belongs to the org. */
export async function getWorkspace(db: Db, workspaceIdRaw: unknown) {
  const id = parseUuid(workspaceIdRaw, 'Company');
  const r = await db.query('select * from workspaces where id = $1', [id]);
  if (!r.rows[0]) throw notFound('Company');
  return r.rows[0];
}

export function tenant<T>(ctx: OrgContext, fn: (db: Db) => Promise<T>) {
  return withTenant(ctx.orgId, fn);
}
