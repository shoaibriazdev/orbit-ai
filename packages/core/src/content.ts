/**
 * Content rules that must not depend on an AI model: post states, claim checks, privacy checks,
 * platform limits and calendar checks. Pure functions, shared by the API, the worker and the web app.
 */
import type { Permission } from './permissions';

// ---------- Platforms ----------
export interface PlatformSpec {
  id: string;
  name: string;
  captionLimit: number;
  hashtagMax: number;
  /** General starting times (local to the company), NOT learned from this account. */
  defaultSlots: string[];
  note: string;
}
export const PLATFORMS: PlatformSpec[] = [
  { id: 'facebook', name: 'Facebook', captionLimit: 63206, hashtagMax: 3, defaultSlots: ['09:00', '13:00'], note: 'Short paragraphs, one clear question or action.' },
  { id: 'instagram', name: 'Instagram', captionLimit: 2200, hashtagMax: 10, defaultSlots: ['11:00', '18:00'], note: 'Strong first line; the rest is cut after about 125 characters.' },
  { id: 'linkedin', name: 'LinkedIn', captionLimit: 3000, hashtagMax: 5, defaultSlots: ['08:30', '12:00'], note: 'Professional, useful, short lines, no clickbait.' },
  { id: 'x', name: 'X', captionLimit: 280, hashtagMax: 2, defaultSlots: ['09:00', '17:00'], note: 'One idea. Must fit in 280 characters including hashtags.' },
  { id: 'threads', name: 'Threads', captionLimit: 500, hashtagMax: 1, defaultSlots: ['10:00', '19:00'], note: 'Conversational, at most 500 characters.' },
  { id: 'tiktok', name: 'TikTok', captionLimit: 2200, hashtagMax: 5, defaultSlots: ['12:00', '19:00'], note: 'Caption supports the video; hook in the first words.' },
  { id: 'youtube', name: 'YouTube', captionLimit: 5000, hashtagMax: 3, defaultSlots: ['15:00'], note: 'First two lines show in search.' },
  { id: 'pinterest', name: 'Pinterest', captionLimit: 500, hashtagMax: 5, defaultSlots: ['20:00'], note: 'Describe the pin with searchable words.' },
  { id: 'google_business', name: 'Google Business', captionLimit: 1500, hashtagMax: 0, defaultSlots: ['10:00'], note: 'Local and factual. No hashtags, no phone number in the text.' },
  { id: 'wordpress', name: 'Blog (WordPress)', captionLimit: 50000, hashtagMax: 0, defaultSlots: ['09:00'], note: 'Article with headings.' },
];
export const PLATFORM_IDS = PLATFORMS.map((p) => p.id);
export const platform = (id: string) => PLATFORMS.find((p) => p.id === id);

export const CONTENT_TYPES = ['post', 'carousel', 'reel', 'story', 'video', 'article', 'poll', 'news', 'quote', 'announcement'] as const;

// ---------- Post states ----------
export const POST_STATUSES = ['idea', 'draft', 'generated', 'pending_approval', 'approved', 'scheduled', 'publishing', 'published', 'failed', 'archived'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];
export const STATUS_LABEL: Record<PostStatus, string> = {
  idea: 'Idea', draft: 'Draft', generated: 'Generated', pending_approval: 'Pending approval', approved: 'Approved',
  scheduled: 'Scheduled', publishing: 'Publishing', published: 'Published', failed: 'Failed', archived: 'Archived',
};
const NEXT: Record<PostStatus, Partial<Record<PostStatus, Permission>>> = {
  idea: { draft: 'content.write', archived: 'content.write' },
  draft: { pending_approval: 'content.write', idea: 'content.write', archived: 'content.write' },
  generated: { pending_approval: 'content.write', draft: 'content.write', archived: 'content.write' },
  pending_approval: { approved: 'content.approve', draft: 'content.write', archived: 'content.write' },
  approved: { scheduled: 'content.schedule', published: 'content.schedule', draft: 'content.write', archived: 'content.write' },
  scheduled: { approved: 'content.schedule', published: 'content.schedule', draft: 'content.write', archived: 'content.schedule' },
  publishing: { published: 'content.schedule', failed: 'content.schedule' },
  failed: { scheduled: 'content.schedule', published: 'content.schedule', draft: 'content.write', archived: 'content.write' },
  published: { archived: 'content.schedule' },
  archived: { draft: 'content.write' },
};
/** Permission needed for a move, or null when the move is not allowed at all. */
export function transitionPermission(from: PostStatus, to: PostStatus): Permission | null {
  return NEXT[from]?.[to] ?? null;
}

// ---------- Checks on the text ----------
export interface ContentFlag {
  kind: 'claim' | 'promise' | 'medical' | 'sensitive' | 'privacy' | 'length' | 'style' | 'placeholder';
  severity: 'info' | 'warn' | 'block';
  text: string;
  message: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[\u2019\u2018]/g, "'").replace(/,(?=\d{3})/g, '').replace(/\s+/g, ' ');

const CLAIM_PATTERNS: RegExp[] = [
  /(?:rs\.?|pkr|usd|\$|£|€)\s?\d[\d.,]*\s?(?:k|m|bn|million|billion|lakh|crore)?/gi,
  /\d[\d.,]*\s?(?:%|percent|per cent|فیصد)/gi,
  /\d[\d.,]*\s?\+?\s?(?:clients?|customers?|providers?|practices?|claims?|years?|specialties|states|countries|employees|experts|projects|readers|times|x)\b/gi,
  /\b(?:within|in|under)\s\d+\s?(?:-\s?\d+\s?)?(?:minutes?|hours?|days?|weeks?)\b/gi,
];
const PROMISES: [RegExp, string][] = [
  [/\bguarantee(?:d|s)?\b|\bzamanat\b|ضمانت/i, 'Guarantee: only allowed when the company has confirmed it'],
  [/\b(?:same|next)[- ]day\b|\b24\s?\/\s?7\b/i, 'Service promise: confirm it is true'],
  [/(?:^|\W)#1\b|\bnumber one\b|\b(?:the )?best (?:in|medical|billing|company)\b|\bleading\b|\btop[- ]rated\b/i, 'Ranking claim: needs proof'],
  [/\bhipaa[- ](?:compliant|certified)\b|\biso[- ]?\d{4,5}\b|\bcertified\b|\baccredited by\b/i, 'Certification claim: needs proof'],
  [/\b(?:free|no cost|risk[- ]free|no risk)\b/i, 'Offer claim: confirm the offer exists'],
  [/\bour clients? (?:say|love|report)|\btestimonial\b|\bcase study\b/i, 'Client proof: must be a real, approved story'],
];
const MEDICAL = /\b(?:cures?|diagnos(?:e|is) yourself|stop taking|start taking|dosage|\d+\s?mg\b|treats? (?:cancer|diabetes|covid)|lose weight fast)\b/i;
const SENSITIVE = /\b(?:breaking|election|vote|minister|prime minister|president|parliament|assembly|senate|court|arrest(?:ed)?|accused|alleg(?:ed|ation)|protest|blast|attack|killed|dead|death|murder|rape|terror\w*|blasphemy|army|military|war|earthquake|crash)\b|وزیر|انتخاب|عدالت|دھماک|حملہ|ہلاک|گرفتار|فوج|بریکنگ/i;

/** Text that looks like an identifiable patient or person record. Such text must never go to an outside AI provider. */
export function findPrivateData(text: string): string[] {
  const out: string[] = [];
  const t = text ?? '';
  if (/\b\d{3}-\d{2}-\d{4}\b/.test(t)) out.push('a social security number');
  if (/\b\d{5}-\d{7}-\d\b/.test(t)) out.push('a CNIC number');
  if (/\b(?:mrn|medical record (?:no|number)|member id|policy (?:no|number)|claim (?:no|number|#))\s*[:#]?\s*[A-Z0-9-]*\d{4,}/i.test(t)) out.push('a medical record, member or claim number');
  if (/\b(?:dob|date of birth)\s*[:\-]?\s*\d{1,4}[\/.\-]\d{1,2}[\/.\-]\d{1,4}/i.test(t)) out.push('a date of birth');
  if (/\b[Pp]atient(?:'s)?\s*(?:name)?\s*[:\-]\s*[A-Z][a-z]+\s+[A-Z][a-z]+/.test(t)) out.push('a patient name');
  if (/\b(?:\d[ -]?){15,16}\b/.test(t) && /\b(?:card|visa|mastercard)\b/i.test(t)) out.push('a card number');
  return out;
}

export interface CheckInput {
  caption: string;
  hook?: string | null;
  cta?: string | null;
  hashtags?: string[];
  platform: string;
  policy: 'general' | 'healthcare' | 'news';
  facts: string[]; // verified facts only
  dontSay?: string[];
}

/** Deterministic review aid. It finds statements a person must confirm; it does not prove a text is true. */
export function checkContent(i: CheckInput): { flags: ContentFlag[]; sensitive: boolean } {
  const flags: ContentFlag[] = [];
  const body = [i.hook, i.caption, i.cta].filter(Boolean).join('\n');
  const known = norm(i.facts.join('\n'));
  const seen = new Set<string>();
  const add = (f: ContentFlag) => {
    const k = `${f.kind}:${norm(f.text)}`;
    if (!seen.has(k)) { seen.add(k); flags.push(f); }
  };
  for (const p of CLAIM_PATTERNS) {
    for (const m of body.matchAll(p)) {
      const text = m[0].trim();
      if (!known.includes(norm(text))) add({ kind: 'claim', severity: 'warn', text, message: 'This number is not in the verified company facts' });
    }
  }
  for (const [re, message] of PROMISES) {
    const m = body.match(re);
    if (m && !known.includes(norm(m[0].trim()))) add({ kind: 'promise', severity: 'warn', text: m[0].trim(), message });
  }
  const med = body.match(MEDICAL);
  if (med) add({ kind: 'medical', severity: i.policy === 'healthcare' ? 'block' : 'warn', text: med[0], message: 'Looks like medical advice. Remove it or have a qualified person review it' });
  for (const p of findPrivateData(body)) add({ kind: 'privacy', severity: 'block', text: p, message: `The text contains ${p}` });
  for (const bad of i.dontSay ?? []) {
    if (bad.length > 2 && norm(body).includes(norm(bad))) add({ kind: 'style', severity: 'warn', text: bad, message: 'The brand kit says never to use this' });
  }
  const ph = body.match(/\[[A-Z][^\]]{2,60}\]/);
  if (ph) add({ kind: 'placeholder', severity: 'block', text: ph[0], message: 'Fill in this placeholder' });
  const spec = platform(i.platform);
  if (spec) {
    const full = composeCaption(i);
    if (full.length > spec.captionLimit) add({ kind: 'length', severity: 'block', text: `${full.length} characters`, message: `${spec.name} allows ${spec.captionLimit}` });
    if ((i.hashtags?.length ?? 0) > Math.max(spec.hashtagMax, 0)) add({ kind: 'length', severity: 'info', text: `${i.hashtags!.length} hashtags`, message: `${spec.hashtagMax} or fewer suit ${spec.name}` });
  }
  let sensitive = false;
  const s = body.match(SENSITIVE);
  if (i.policy === 'news') {
    sensitive = true;
    add({ kind: 'sensitive', severity: 'info', text: s?.[0] ?? 'news', message: 'News content: a person must check the source before approval' });
  } else if (s && i.policy !== 'healthcare') {
    sensitive = true;
    add({ kind: 'sensitive', severity: 'warn', text: s[0], message: 'Sensitive topic: a person must check it before approval' });
  }
  return { flags, sensitive };
}

export function cleanHashtag(h: string): string {
  const t = h.replace(/^#+/, '').replace(/[^\p{L}\p{N}\p{M}_]/gu, '');
  return t ? `#${t}` : '';
}

/** The exact text a person would paste into the platform. */
export function composeCaption(p: { hook?: string | null; caption: string; cta?: string | null; hashtags?: string[]; linkUrl?: string | null }): string {
  const parts: string[] = [];
  if (p.hook && !p.caption.trim().startsWith(p.hook.trim())) parts.push(p.hook.trim());
  parts.push(p.caption.trim());
  if (p.cta && !p.caption.includes(p.cta)) parts.push(p.cta.trim());
  if (p.linkUrl && !p.caption.includes(p.linkUrl)) parts.push(p.linkUrl);
  const tags = (p.hashtags ?? []).map(cleanHashtag).filter(Boolean).join(' ');
  if (tags) parts.push(tags);
  return parts.filter(Boolean).join('\n\n');
}

// ---------- Calendar ----------
/** UTC instant for a wall-clock time in a time zone (handles daylight saving). */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const want = Date.UTC(y, m - 1, d, hh, mm);
  let t = want;
  for (let i = 0; i < 3; i++) {
    const diff = want - wallClock(new Date(t), tz);
    if (!diff) break;
    t += diff;
  }
  return new Date(t);
}
function wallClock(at: Date, tz: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
}
export function dateInZone(at: Date | string, tz: string): string {
  return new Date(wallClock(new Date(at), tz)).toISOString().slice(0, 10);
}
export function timeInZone(at: Date | string, tz: string): string {
  return new Date(wallClock(new Date(at), tz)).toISOString().slice(11, 16);
}
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function isTimeZone(tz: string): boolean {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}

export interface CalendarPost { id: string; workspaceId: string; platform: string; title: string; caption: string; scheduledAt: string | null; status: string }
export interface CalendarIssue { kind: 'conflict' | 'duplicate' | 'gap'; postIds: string[]; date?: string; workspaceId: string; message: string }

const words = (s: string) => new Set(norm(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3));
export function similarity(a: string, b: string): number {
  const x = words(a), y = words(b);
  if (x.size < 5 || y.size < 5) return norm(a) === norm(b) && a.trim() ? 1 : 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both);
}

/** Same platform within an hour, nearly the same text on the same platform, and empty days inside the planned range. */
export function calendarIssues(posts: CalendarPost[], range: { from: string; to: string; tz: string }, conflictMinutes = 60): CalendarIssue[] {
  const out: CalendarIssue[] = [];
  const active = posts.filter((p) => p.status !== 'archived');
  const planned = active.filter((p) => p.scheduledAt).sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!));
  for (let i = 0; i < planned.length; i++) {
    for (let j = i + 1; j < planned.length; j++) {
      const a = planned[i], b = planned[j];
      if (Date.parse(b.scheduledAt!) - Date.parse(a.scheduledAt!) >= conflictMinutes * 60_000) break;
      if (a.workspaceId === b.workspaceId && a.platform === b.platform) {
        out.push({ kind: 'conflict', postIds: [a.id, b.id], workspaceId: a.workspaceId, message: `"${a.title}" and "${b.title}" are less than ${conflictMinutes} minutes apart on ${platform(a.platform)?.name ?? a.platform}` });
      }
    }
  }
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i], b = active[j];
      if (a.workspaceId === b.workspaceId && a.platform === b.platform && similarity(a.caption, b.caption) > 0.7) {
        out.push({ kind: 'duplicate', postIds: [a.id, b.id], workspaceId: a.workspaceId, message: `"${a.title}" and "${b.title}" are almost the same` });
      }
    }
  }
  for (const ws of new Set(planned.map((p) => p.workspaceId))) {
    const days = new Set(planned.filter((p) => p.workspaceId === ws).map((p) => dateInZone(p.scheduledAt!, range.tz)));
    const sorted = [...days].sort();
    for (let d = addDays(sorted[0], 1); d < sorted[sorted.length - 1]; d = addDays(d, 1)) {
      if (!days.has(d) && d >= range.from && d <= range.to) out.push({ kind: 'gap', postIds: [], date: d, workspaceId: ws, message: `Nothing planned on ${d}` });
    }
  }
  return out;
}
