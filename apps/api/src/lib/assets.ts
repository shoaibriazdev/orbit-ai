import { randomUUID } from 'node:crypto';
import { writeAudit } from '@aisos/db';
import { objectKey, saveBuffer } from './storage';
import { tenant, type OrgContext } from './tenancy';

export interface NewAsset {
  data: Buffer;
  filename: string;
  mime: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  origin: 'ai' | 'stock' | 'edit' | 'export';
  license?: string | null;
  sourceUrl?: string | null;
  tags?: string[];
  metadata?: Record<string, unknown>;
}

/** Store a file the server made itself (AI image, edit, export) in the company's media library. */
export async function saveAsset(ctx: OrgContext, workspaceId: string, a: NewAsset, ip: string) {
  const id = randomUUID();
  const key = objectKey(ctx.orgId, workspaceId, id);
  const saved = await saveBuffer(key, a.data);
  const filename = a.filename.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) || 'file';
  return tenant(ctx, async (db) => {
    const r = await db.query(
      `insert into media_assets (id, org_id, workspace_id, filename, mime, kind, size_bytes, sha256, storage_key, license, source_url, uploaded_by, tags, origin, metadata, probe_status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'done') returning *`,
      [id, ctx.orgId, workspaceId, filename, a.mime, a.kind, saved.size, saved.sha256, key, a.license ?? null, a.sourceUrl ?? null, ctx.user.id, a.tags ?? [], a.origin, JSON.stringify(a.metadata ?? {})],
    );
    await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: `media.${a.origin === 'ai' ? 'generated' : a.origin === 'stock' ? 'imported' : 'created'}`, targetType: 'media_asset', targetId: id, data: { filename, size: saved.size }, ip });
    return r.rows[0];
  });
}
