import { sha256Hex, stableStringify } from '@aisos/core';
import type { Db } from './pool';

export interface AuditEvent {
  orgId: string;
  actorType: 'user' | 'agent' | 'system';
  actorId?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  data?: Record<string, unknown>;
  ip?: string | null;
}

interface AuditRow {
  id: string | number;
  org_id: string;
  actor_type: string;
  actor_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  data: unknown;
  ip: string | null;
  created_at: Date | string;
  prev_hash: string;
  hash: string;
}

export const GENESIS_HASH = 'GENESIS';

export function auditHash(r: Omit<AuditRow, 'id' | 'hash'>): string {
  const createdAt = r.created_at instanceof Date ? r.created_at.toISOString() : new Date(r.created_at).toISOString();
  return sha256Hex(
    stableStringify([
      r.org_id,
      r.actor_type,
      r.actor_id ?? null,
      r.action,
      r.target_type ?? null,
      r.target_id ?? null,
      r.data ?? {},
      r.ip ?? null,
      createdAt,
      r.prev_hash,
    ]),
  );
}

/** Append a hash-chained audit entry. Must run inside withTenant(orgId). */
export async function writeAudit(db: Db, e: AuditEvent): Promise<void> {
  await db.query('select pg_advisory_xact_lock(hashtext($1))', [`audit:${e.orgId}`]);
  const prev = await db.query<{ hash: string }>(
    'select hash from audit_log where org_id = $1 order by id desc limit 1',
    [e.orgId],
  );
  const row = {
    org_id: e.orgId,
    actor_type: e.actorType,
    actor_id: e.actorId ?? null,
    action: e.action,
    target_type: e.targetType ?? null,
    target_id: e.targetId ?? null,
    data: e.data ?? {},
    ip: e.ip ?? null,
    created_at: new Date().toISOString(),
    prev_hash: prev.rows[0]?.hash ?? GENESIS_HASH,
  };
  const hash = auditHash(row);
  await db.query(
    `insert into audit_log (org_id, actor_type, actor_id, action, target_type, target_id, data, ip, created_at, prev_hash, hash)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [row.org_id, row.actor_type, row.actor_id, row.action, row.target_type, row.target_id, JSON.stringify(row.data), row.ip, row.created_at, row.prev_hash, hash],
  );
}

export interface ChainCheck {
  ok: boolean;
  checked: number;
  brokenAtId: string | null;
  reason: string | null;
}

/** Re-compute the whole chain for one organization. Must run inside withTenant(orgId). */
export async function verifyAuditChain(db: Db, orgId: string): Promise<ChainCheck> {
  const { rows } = await db.query<AuditRow>('select * from audit_log where org_id = $1 order by id asc', [orgId]);
  let prev = GENESIS_HASH;
  for (const r of rows) {
    if (r.prev_hash !== prev) return { ok: false, checked: rows.length, brokenAtId: String(r.id), reason: 'prev_hash mismatch' };
    if (auditHash(r) !== r.hash) return { ok: false, checked: rows.length, brokenAtId: String(r.id), reason: 'content hash mismatch' };
    prev = r.hash;
  }
  return { ok: true, checked: rows.length, brokenAtId: null, reason: null };
}
