import { z } from 'zod';
import { addDays, isTimeZone, PLATFORM_IDS, zonedToUtc } from '@aisos/core';
import { withTenant, writeAudit, type Db } from '@aisos/db';
import { loadCompany } from './company';
import { insertPost, notify, regenerateSection } from './content';

/**
 * Automation Builder. A rule is "when this happens, do that", inside one company.
 * Rules never approve, schedule or publish: they write drafts, send drafts for approval and notify people.
 */

const platformId = z.string().refine((p) => PLATFORM_IDS.includes(p), 'Unknown platform');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 09:30');

export const TRIGGER = z.discriminatedUnion('type', [
  z.object({ type: z.literal('schedule'), every: z.enum(['day', 'week']), at: hhmm, weekday: z.number().int().min(0).max(6).optional(), tz: z.string().max(64).refine(isTimeZone, 'Unknown time zone').default('UTC') }),
  z.object({ type: z.literal('news'), source: z.enum(['news', 'trends', 'any']).default('any'), keywords: z.array(z.string().trim().min(2).max(60)).max(10).default([]) }),
  z.object({ type: z.literal('post_status'), status: z.enum(['generated', 'draft', 'pending_approval', 'approved', 'published', 'failed']) }),
]);
export const ACTION = z.discriminatedUnion('type', [
  z.object({ type: z.literal('draft_posts'), brief: z.string().trim().max(2000).default(''), platforms: z.array(platformId).min(1).max(5), count: z.number().int().min(1).max(10).default(1), language: z.string().trim().max(40).default('English') }),
  z.object({ type: z.literal('send_for_approval') }),
  z.object({ type: z.literal('notify'), message: z.string().trim().max(300).default('') }),
]);
export type Trigger = z.infer<typeof TRIGGER>;
export type Action = z.infer<typeof ACTION>;

/** A rule that cannot work is refused when it is saved, not when it runs. */
export function checkRule(t: Trigger, a: Action): string | null {
  if (a.type === 'send_for_approval' && !(t.type === 'post_status' && ['generated', 'draft'].includes(t.status))) return 'Only new drafts can be sent for approval. Use "When a post becomes draft (or AI draft)".';
  if (a.type === 'draft_posts' && t.type === 'post_status') return 'Writing posts needs a time or a news story to start from.';
  if (a.type === 'draft_posts' && t.type === 'schedule' && a.brief.length < 5) return 'Say what the posts should be about.';
  if (t.type === 'schedule' && t.every === 'week' && t.weekday === undefined) return 'Choose the day of the week.';
  return null;
}

/** The next time a schedule rule runs, after the given moment. */
export function nextRun(t: Trigger, after: Date = new Date()): Date {
  if (t.type !== 'schedule') return new Date(after.getTime() + (t.type === 'news' ? 10 : 5) * 60_000);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: t.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(after);
  for (let i = 0; i <= 8; i++) {
    const date = addDays(today, i);
    const at = zonedToUtc(date, t.at, t.tz);
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (at > after && (t.every === 'day' || weekday === t.weekday)) return at;
  }
  return new Date(after.getTime() + 86_400_000);
}

export function describeRule(t: Trigger, a: Action): string {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const when = t.type === 'schedule' ? (t.every === 'day' ? `Every day at ${t.at}` : `Every ${days[t.weekday ?? 1]} at ${t.at}`) + ` (${t.tz})`
    : t.type === 'news' ? `When a new ${t.source === 'any' ? 'story' : t.source === 'news' ? 'news story' : 'trending search'} arrives${t.keywords.length ? ` about ${t.keywords.join(', ')}` : ''}`
      : `When a post becomes ${t.status.replace('_', ' ')}`;
  const what = a.type === 'draft_posts' ? `write ${a.count} draft${a.count > 1 ? 's' : ''} for ${a.platforms.join(', ')}` : a.type === 'send_for_approval' ? 'send it for approval' : 'notify the team';
  return `${when}, ${what}.`;
}

// ---------- Stories to drafts (shared with the Trends page) ----------
export interface StoryDraftOptions { platform: string; withAi: boolean; angle?: string; language?: string }

/** A draft from a feed story. It keeps the source link and asks a person to check it. */
export async function draftFromStory(orgId: string, actorId: string | null, itemId: string, o: StoryDraftOptions, check?: (workspaceId: string) => void) {
  const { item, c } = await withTenant(orgId, async (db) => {
    const item = (await db.query('select i.*, s.kind, s.name source_name from feed_items i join feed_sources s on s.id = i.source_id where i.id = $1', [itemId])).rows[0];
    if (!item) return { item: null, c: null };
    check?.(item.workspace_id);
    return { item, c: (await loadCompany(db, item.workspace_id))! };
  });
  if (!item || !c) return null;
  const source = item.link ?? item.related?.[0]?.url ?? null;
  const isNews = item.kind === 'news' || c.ws.content_policy === 'news';
  const facts = [item.title, item.summary, ...(item.related ?? []).map((r: any) => `${r.title} (${r.source ?? 'source'})`)].filter(Boolean).join(' | ').slice(0, 1500);
  const draft = { title: item.title.slice(0, 200), platform: o.platform, caption: '', hook: null, cta: null, hashtags: [] as string[], language: o.language ?? 'English' };
  let caption = '';
  let meta: { provider: string; model: string } | null = null;
  if (o.withAi) {
    const instruction = [
      item.kind === 'trends' ? `People are searching for "${item.title}" right now. Write a post that connects this to the company only if it fits naturally.` : 'Write a post about this news story.',
      'Use only the facts given here. Do not add numbers, names, quotes or events that are not in them. Say where the story comes from.',
      o.angle ? `Angle: ${o.angle}` : '',
    ].filter(Boolean).join(' ');
    const r = await regenerateSection({ orgId, workspaceId: c.ws.id, actorId, purpose: 'story-draft' }, c, { ...draft, caption: `Story: ${facts}` }, 'caption', instruction.slice(0, 500));
    caption = r.value;
    meta = r.meta;
  }
  return withTenant(orgId, async (db) => {
    const row = await insertPost(db, c, orgId, actorId, {
      ...draft, status: o.withAi ? 'draft' : 'idea', contentType: isNews ? 'news' : 'post', caption, linkUrl: source,
      aiMeta: meta ? { ...meta, source: 'story', storyId: item.id } : { source: 'story', storyId: item.id },
    });
    await db.query(
      `insert into post_reviews (org_id, workspace_id, post_id, kind, body, user_id) values ($1,$2,$3,'comment',$4,$5)`,
      [orgId, c.ws.id, row.id, `From ${item.source_name}: ${item.title}${source ? `\n${source}` : ''}\nCheck the source before this is published.`, actorId],
    );
    await db.query("update feed_items set status = 'used', post_id = $2 where id = $1", [item.id, row.id]);
    return row;
  });
}

// ---------- Running a rule (worker) ----------
export interface RuleDeps {
  /** Starts the AI writing job for a campaign the rule created. */
  enqueueCampaign: (orgId: string, campaignId: string) => Promise<void>;
  /** Throws when the emergency stop is on. */
  assertAllowed: (orgId: string) => Promise<void>;
}
const MAX_EVENTS = 5;

async function newEvents(db: Db, rule: any, t: Trigger): Promise<{ id: string; title: string; at: Date; status?: string }[]> {
  if (t.type === 'news') {
    const words = t.keywords.map((k) => `%${k.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
    return (await db.query(
      `select i.id, i.title, i.fetched_at at from feed_items i join feed_sources s on s.id = i.source_id
        where i.workspace_id = $1 and i.fetched_at > $2 and i.status = 'new' and ($3 = 'any' or s.kind = $3)
          and (cardinality($4::text[]) = 0 or i.title ilike any($4) or coalesce(i.summary, '') ilike any($4))
        order by i.fetched_at limit ${MAX_EVENTS}`, [rule.workspace_id, rule.cursor_at, t.source, words])).rows;
  }
  if (t.type === 'post_status') {
    return (await db.query(
      `select id, title, updated_at at, status from posts where workspace_id = $1 and status = $2 and updated_at > $3 order by updated_at limit ${MAX_EVENTS}`,
      [rule.workspace_id, t.status, rule.cursor_at])).rows;
  }
  return [];
}

/** Runs one rule if it is due. Returns what it did, in words. */
export async function runAutomation(orgId: string, id: string, deps: RuleDeps): Promise<string> {
  const rule = await withTenant(orgId, async (db) => (await db.query("select * from automations where id = $1 and enabled and status = 'active'", [id])).rows[0]);
  if (!rule) return 'not active';
  const t = TRIGGER.parse(rule.trigger);
  const a = ACTION.parse(rule.action);
  const started = new Date();
  const finish = (result: string | null, error: string | null, cursor?: Date) =>
    withTenant(orgId, async (db) => {
      await db.query(
        `update automations set next_run_at = $2, last_run_at = case when $3::text is not null or $4::text is not null then now() else last_run_at end,
           last_result = coalesce($3, last_result), last_error = $4, run_count = run_count + case when $3::text is not null then 1 else 0 end,
           cursor_at = coalesce($5, cursor_at) where id = $1`,
        [id, nextRun(t, started), result, error, cursor ?? null]);
      if (result || error) await writeAudit(db, { orgId, actorType: 'system', actorId: 'automation', action: error ? 'automation.failed' : 'automation.ran', targetType: 'automation', targetId: id, data: { result, error } });
    });

  const events = t.type === 'schedule' ? [] : await withTenant(orgId, (db) => newEvents(db, rule, t));
  if (t.type !== 'schedule' && !events.length) { await finish(null, null); return 'nothing new'; }
  const cursor = events.length ? new Date(Math.max(...events.map((e) => new Date(e.at).getTime()))) : undefined;
  try {
    let done = '';
    if (a.type === 'notify') {
      await withTenant(orgId, async (db) => {
        if (!events.length) await notify(db, orgId, { workspaceId: rule.workspace_id, kind: 'automation', title: rule.name, body: a.message || describeRule(t, a), link: '/automation' });
        for (const e of events) await notify(db, orgId, { workspaceId: rule.workspace_id, kind: 'automation', title: `${rule.name}: ${e.title}`.slice(0, 200), body: a.message || undefined, link: t.type === 'news' ? '/trends?tab=news' : `/content?post=${e.id}` });
      });
      done = `Notified the team${events.length ? ` about ${events.length} item${events.length > 1 ? 's' : ''}` : ''}.`;
    } else if (a.type === 'send_for_approval') {
      let sent = 0;
      await withTenant(orgId, async (db) => {
        for (const e of events) {
          const r = await db.query("update posts set status = 'pending_approval', updated_at = now() where id = $1 and status in ('draft', 'generated') returning id", [e.id]);
          if (r.rowCount) {
            sent++;
            await writeAudit(db, { orgId, actorType: 'system', actorId: 'automation', action: 'post.transition', targetType: 'post', targetId: e.id, data: { to: 'pending_approval', automation: id } });
          }
        }
        if (sent) await notify(db, orgId, { workspaceId: rule.workspace_id, kind: 'automation', title: `${sent} post${sent > 1 ? 's' : ''} waiting for approval`, body: rule.name, link: '/approvals' });
      });
      done = `Sent ${sent} draft${sent === 1 ? '' : 's'} for approval.`;
    } else {
      await deps.assertAllowed(orgId); // AI may cost money: the emergency stop is checked first
      if (t.type === 'news') {
        let made = 0;
        for (const e of events.slice(0, a.count)) {
          for (const p of a.platforms) if (await draftFromStory(orgId, rule.created_by, e.id, { platform: p, withAi: true, angle: a.brief || undefined, language: a.language })) made++;
        }
        await withTenant(orgId, (db) => notify(db, orgId, { workspaceId: rule.workspace_id, kind: 'automation', title: `${made} draft${made === 1 ? '' : 's'} from new stories`, body: `${rule.name}. Check each source before it is published.`, link: '/content' }));
        done = `Wrote ${made} draft${made === 1 ? '' : 's'} from new stories.`;
      } else {
        const today = new Date().toISOString().slice(0, 10);
        const camp = await withTenant(orgId, async (db) => (await db.query(
          `insert into campaigns (org_id, workspace_id, name, brief, platforms, language, start_date, days, post_count, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
          [orgId, rule.workspace_id, `${rule.name} (${today})`.slice(0, 120), a.brief, a.platforms, a.language, today, t.type === 'schedule' && t.every === 'week' ? 7 : 1, a.count, rule.created_by])).rows[0]);
        await deps.enqueueCampaign(orgId, camp.id);
        done = `Started writing ${a.count} draft${a.count > 1 ? 's' : ''}.`;
      }
    }
    await finish(done, null, cursor);
    return done;
  } catch (err) {
    const msg = (err as Error).message.slice(0, 300);
    await finish(null, msg, undefined);
    return `failed: ${msg}`;
  }
}
