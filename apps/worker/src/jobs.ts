import { refreshYoutube, withGlobal, withTenant, writeAudit } from '@aisos/db';
import { SOCIAL_PROVIDER_INFO, isSocialProvider, platform } from '@aisos/core';
import { notify, runCampaign } from '@aisos/engine';
import { assertAutopilotAllowed, AutopilotStoppedError } from './guards';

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

/** Posts whose time has come. Nothing is published by itself: people get a reminder to publish by hand. */
export async function duePostsScan(): Promise<{ reminded: number }> {
  const due = await withGlobal(async (db) => (await db.query('select * from due_posts()')).rows);
  let reminded = 0;
  for (const d of due) {
    await withTenant(d.org_id, async (db) => {
      const p = (await db.query("update posts set due_notified_at = now() where id = $1 and status = 'scheduled' and scheduled_at <= now() and due_notified_at is null returning id, workspace_id, title, platform", [d.post_id])).rows[0];
      if (!p) return; // moved or already handled
      reminded++;
      await notify(db, d.org_id, { workspaceId: p.workspace_id, kind: 'due', title: `Time to publish: ${p.title}`, body: `Publish it on ${platform(p.platform)?.name ?? p.platform}, then mark it as published. Automatic publishing is not connected.`, link: `/queue?post=${p.id}` });
      await writeAudit(db, { orgId: d.org_id, actorType: 'system', actorId: 'worker', action: 'post.due', targetType: 'post', targetId: p.id, data: { platform: p.platform } });
    });
  }
  return { reminded };
}

/** Runs one campaign; returns the pause before the next try when a free limit is used up. */
export async function campaignJob(orgId: string, campaignId: string): Promise<{ status: string; retryInMs?: number }> {
  try {
    await assertAutopilotAllowed(orgId); // AI calls may cost money
  } catch (err) {
    if (!(err instanceof AutopilotStoppedError)) throw err;
    await withTenant(orgId, (db) => db.query("update campaigns set status = 'waiting', error = $2, updated_at = now() where id = $1 and status in ('queued', 'running', 'waiting')", [campaignId, `${err.message}. The campaign continues when it is turned off.`]));
    return { status: 'waiting', retryInMs: 10 * 60_000 };
  }
  return runCampaign(orgId, campaignId, { patienceMs: 90_000 });
}

/** Campaigns that a restart cut off in the middle. */
export async function stuckCampaigns(): Promise<{ org_id: string; campaign_id: string }[]> {
  return withGlobal(async (db) => (await db.query("select * from stuck_campaigns(interval '10 minutes')")).rows);
}
