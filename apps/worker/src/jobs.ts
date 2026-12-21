import { refreshFeed, refreshSocial, refreshYoutube, withGlobal, withTenant, writeAudit } from '@aisos/db';
import { platform } from '@aisos/core';
import { notify, runAutomation, runCampaign } from '@aisos/engine';
import { assertAutopilotAllowed, AutopilotStoppedError } from './guards';

/** Renews social logins before they run out. An account that cannot be renewed is marked so a person can connect it again. */
export async function tokenRefreshScan(): Promise<{ scanned: number; markedReconnect: number }> {
  const due = await withGlobal(async (db) => (await db.query("select * from due_token_refresh(interval '7 days')")).rows); // each platform has its own margin
  let marked = 0;
  for (const d of due) {
    try {
      const refresh = d.provider === 'youtube' ? refreshYoutube : refreshSocial;
      if (await withTenant(d.org_id, (db) => refresh(db, d.org_id, d.account_id))) marked++;
    } catch {
      console.warn('Login renewal will be tried again at the next check', d.provider, d.account_id);
    }
  }
  return { scanned: due.length, markedReconnect: marked };
}

/** Reads public trend and news feeds. Stories only become drafts when a person or Claude asks. */
export async function feedScan(): Promise<{ checked: number; added: number; failed: number }> {
  const due = await withGlobal(async (db) => (await db.query('select * from due_feeds()')).rows);
  let added = 0;
  let failed = 0;
  for (const d of due) {
    const r = await withTenant(d.org_id, (db) => refreshFeed(db, d.source_id));
    added += r.added;
    if (r.error) failed++;
  }
  return { checked: due.length, added, failed };
}

/** Automation rules that are due. Rules write drafts and notify people; they never publish. */
export async function automationScan(enqueueCampaign: (orgId: string, campaignId: string) => Promise<void>): Promise<{ checked: number; results: string[] }> {
  const due = await withGlobal(async (db) => (await db.query('select * from due_automations()')).rows);
  const results: string[] = [];
  for (const d of due) results.push(await runAutomation(d.org_id, d.automation_id, { enqueueCampaign, assertAllowed: assertAutopilotAllowed }));
  return { checked: due.length, results: results.filter((r) => r !== 'nothing new') };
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
