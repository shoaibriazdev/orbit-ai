import { openPlatform, sealForOrg, openForOrg } from '@aisos/core';
import type { Db } from './pool';
import { writeAudit } from './audit';

export const readScope = 'https://www.googleapis.com/auth/youtube.readonly';

export async function youtubeApp(db: Db) {
  const row = (await db.query("select value, secret_enc from platform_settings where key='oauth.youtube'")).rows[0];
  if (!row?.secret_enc || !row.value.clientId) return null;
  return { client_id: String(row.value.clientId), client_secret: openPlatform(row.secret_enc, 'oauth.youtube') };
}

export async function googleToken(params: Record<string,string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', body: new URLSearchParams(params), redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  const t = await res.json() as Record<string,unknown>;
  if (!res.ok && ['invalid_grant','invalid_client'].includes(String(t.error))) return null;
  if (!res.ok || typeof t.access_token !== 'string' || !t.access_token ||
      typeof t.expires_in !== 'number' || t.expires_in <= 0) throw new Error('Google token service unavailable');
  return {
    access: t.access_token, refresh: typeof t.refresh_token === 'string' ? t.refresh_token : null,
    expires: new Date(Date.now() + t.expires_in * 1000),
    scopes: typeof t.scope === 'string' ? t.scope.split(' ') : undefined,
  };
}

export function protect(dek: string, workspace: string, channel: string, access: string, refresh: string) {
  const key = 'youtube:' + workspace + ':' + channel;
  return [sealForOrg(dek, access, key + ':access'), sealForOrg(dek, refresh, key + ':refresh')];
}

export async function refreshYoutube(db: Db, orgId: string, id: string) {
  const a = (await db.query(`select s.*, o.dek_wrapped from social_accounts s join orgs o on s.org_id=o.id
    where s.id=$1 and s.provider='youtube' and s.status='connected'
    and s.expires_at < now()+interval '15 minutes' for update of s skip locked`, [id])).rows[0];
  if (!a) return false;
  const client = await youtubeApp(db);
  const refresh = a.refresh_enc && openForOrg(a.dek_wrapped, a.refresh_enc,
    'youtube:' + a.workspace_id + ':' + a.external_id + ':refresh');
  const t = client && refresh ? await googleToken({...client, grant_type:'refresh_token', refresh_token:refresh}) : null;
  const reconnect = !t || !!(t.scopes && !t.scopes.includes(readScope));
  if (t && !reconnect) {
    const encrypted = protect(a.dek_wrapped, a.workspace_id, a.external_id, t.access, t.refresh || refresh);
    await db.query('update social_accounts set token_enc=$2, refresh_enc=$3, expires_at=$4, scopes=$5, updated_at=now() where id=$1',
      [id, ...encrypted, t.expires, t.scopes ?? a.scopes]);
  } else {
    await db.query(`update social_accounts set status='needs_reconnect', status_message='Authorize YouTube again',
      token_enc=null, refresh_enc=null, capabilities='{}', updated_at=now() where id=$1`, [id]);
  }
  await writeAudit(db, {orgId, actorType:'system', actorId:'worker', action:reconnect ? 'social.needs_reconnect' : 'social.refreshed',
    targetType:'social_account', targetId:id, data:{provider:'youtube'}});
  return reconnect;
}
