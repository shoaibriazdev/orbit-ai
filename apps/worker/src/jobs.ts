import { refreshYoutube, withGlobal, withTenant, writeAudit } from '@aisos/db';
import { SOCIAL_PROVIDER_INFO, isSocialProvider } from '@aisos/core';

/**
 * Scans for social tokens that expire within the next hour. Platforms whose integration is not
 * implemented yet cannot be refreshed, so the account is marked "needs_reconnect" and the change
 * is written to the audit log (the UI shows a reconnect notice). Real refresh logic is added per
 * platform starting with YouTube in M2.
 */
export async function tokenRefreshScan(): Promise<{ scanned: number; markedReconnect: number }> {
  const due = await withGlobal(async (db) => (await db.query("select * from due_token_refresh(interval '1 hour')")).rows);
  let marked = 0;
  for (const d of due) {
    const provider = String(d.provider);
    if (provider === 'youtube') {
      try {
        if (await withTenant(d.org_id, db => refreshYoutube(db, d.org_id, d.account_id))) marked++;
      } catch {
        console.warn('YouTube refresh deferred to next scan', d.account_id);
      }
      continue;
    }
    const implemented = isSocialProvider(provider) && SOCIAL_PROVIDER_INFO[provider].implemented;
    if (implemented) continue; // provider-specific refresh handler (M2+)
    await withTenant(d.org_id, async (db) => {
      const r = await db.query(
        `update social_accounts set status = 'needs_reconnect', status_message = 'Token expiring and automatic refresh is not available for this platform yet', updated_at = now()
          where id = $1 and status = 'connected' returning id`,
        [d.account_id],
      );
      if (r.rowCount) {
        marked++;
        await writeAudit(db, { orgId: d.org_id, actorType: 'system', actorId: 'worker', action: 'social.needs_reconnect', targetType: 'social_account', targetId: d.account_id, data: { provider: d.provider } });
      }
    });
  }
  return { scanned: due.length, markedReconnect: marked };
}
