import { platform, STATUS_LABEL, type PostStatus } from '@aisos/core/content';
import type { Tone } from '@/components/ui';

export { STATUS_LABEL };
export const platformName = (id: string) => platform(id)?.name ?? id;
export const STATUS_TONE: Record<PostStatus, Tone> = {
  idea: 'neutral', draft: 'neutral', generated: 'ai', pending_approval: 'amber', approved: 'brand', scheduled: 'brand', publishing: 'brand', published: 'green', failed: 'red', archived: 'neutral',
};
export const num = (n: number | null | undefined) => (n === null || n === undefined ? '–' : n.toLocaleString());
export const money = (n: number) => (n === 0 ? '$0' : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);

/** "Mon 1 Mar, 09:00" in a chosen time zone. */
export function when(iso: string | null, tz?: string, opts: { date?: boolean; zone?: boolean } = {}): string {
  if (!iso) return 'No date';
  return new Intl.DateTimeFormat('en-GB', {
    ...(opts.date === false ? {} : { weekday: 'short', day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz, ...(opts.zone ? { timeZoneName: 'short' } : {}),
  }).format(new Date(iso));
}
export const isUrdu = (s: string | null | undefined) => /[\u0600-\u06FF]/.test(s ?? '');
/** Direction and font for text that may be Urdu. */
export const textDir = (s: string | null | undefined) => (isUrdu(s) ? { dir: 'rtl' as const, lang: 'ur' } : { dir: 'ltr' as const });

const ACTIONS: Record<string, string> = {
  'post.created': 'created a post', 'post.edited': 'edited a post', 'post.moved': 'moved a post', 'post.pending_approval': 'sent a post for approval', 'post.approved': 'approved a post', 'post.scheduled': 'scheduled a post',
  'post.published': 'marked a post as published', 'post.draft': 'returned a post to draft', 'post.archived': 'archived a post', 'post.verified': 'checked the facts in a post', 'post.due': 'sent a publishing reminder', 'post.duplicated': 'copied a post',
  'post.restored': 'restored an older version', 'post.sent_back': 'returned a post because its design changed', 'campaign.created': 'started a campaign', 'campaign.completed': 'finished a campaign', 'design.generated': 'made a carousel with AI',
  'media.generated': 'made a picture with AI', 'media.imported': 'added a stock picture', 'media.created': 'saved a new file', 'media.uploaded': 'uploaded a file', 'ai_provider.created': 'added an AI provider', 'ai_provider.updated': 'changed an AI provider',
  'ai_provider.removed': 'removed an AI provider', 'ai_provider.tested': 'tested an AI provider', 'ai.settings_changed': 'changed AI settings', 'company.imported': 'imported a company', 'auth.login': 'signed in', 'brand.updated': 'updated a brand kit',
};
export const actionText = (a: string) => ACTIONS[a] ?? a.replace(/[._]/g, ' ');

export const LANGUAGES = ['English', 'Urdu', 'Roman Urdu'];
/** Companies store a short code ("en"); the AI and people read the name. */
export const languageName = (code: string | null | undefined) => ({ en: 'English', ur: 'Urdu' })[code ?? 'en'] ?? code ?? 'English';
