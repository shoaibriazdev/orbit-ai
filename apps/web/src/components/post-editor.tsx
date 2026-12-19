'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Archive, CheckCircle2, ClipboardCopy, Copy, GalleryHorizontalEnd, ImagePlus, Languages, RotateCcw, Send, ShieldCheck, Sparkles, Undo2, X } from 'lucide-react';
import { composeCaption, CONTENT_TYPES, dateInZone, platform, PLATFORMS, timeInZone, zonedToUtc, type PostStatus } from '@aisos/core/content';
import { api, ApiError, timeAgo } from '@/lib/api';
import { LANGUAGES, textDir, when } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { CompanyMark } from './company-mark';
import { MediaPicker } from './media-picker';
import { Flags, PostPreview, PostStatusBadge, type Post } from './post-bits';
import { Alert, ask, Button, cn, Field, IconButton, Input, Modal, Select, Skeleton, Switch, Tabs, Textarea, toast, toastError } from './ui';

interface Detail { post: Post; versions: { version: number; note: string | null; created_at: string; name: string | null }[]; reviews: { id: string; kind: string; body: string | null; created_at: string; name: string | null }[] }
type Draft = Pick<Post, 'title' | 'contentType' | 'platform' | 'language' | 'hook' | 'caption' | 'cta' | 'hashtags' | 'linkUrl' | 'imagePrompt' | 'mediaIds'>;
type Section = 'title' | 'hook' | 'caption' | 'cta' | 'hashtags' | 'imagePrompt';
const pick = (p: Post): Draft => ({ title: p.title, contentType: p.contentType, platform: p.platform, language: p.language, hook: p.hook, caption: p.caption, cta: p.cta, hashtags: p.hashtags, linkUrl: p.linkUrl, imagePrompt: p.imagePrompt, mediaIds: p.mediaIds });
const REVIEW: Record<string, string> = { submitted: 'sent this for approval', approved: 'approved this', rejected: 'rejected this', changes_requested: 'asked for changes', comment: 'wrote', verified: 'checked the facts' };

export function localTime(iso: string | null, tz: string) { return iso ? `${dateInZone(new Date(iso), tz)}T${timeInZone(new Date(iso), tz)}` : ''; }
export function fromLocal(v: string, tz: string) { const [d, t] = v.split('T'); return zonedToUtc(d, t.slice(0, 5), tz).toISOString(); }

/** Approve with the confirmations the server asks for. Returns true when the post moved. */
export async function movePost(orgId: string, post: Pick<Post, 'id' | 'flags'>, to: PostStatus, extra: Record<string, unknown> = {}): Promise<boolean> {
  const send = (more = {}) => api(`/orgs/${orgId}/posts/${post.id}/transition`, { body: { to, ...extra, ...more } });
  try {
    await send();
    return true;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    if (e.code === 'FLAGS') {
      const ok = await ask({ title: 'Are these statements true?', confirm: 'Yes, all are true. Approve', body: <Flags flags={post.flags.filter((f) => f.severity === 'warn')} /> });
      if (ok === null) return false;
      try { await send({ acknowledgeFlags: true }); return true; } catch (x) { toastError(x); return false; }
    }
    if (e.code === 'NEEDS_VERIFICATION') {
      const note = await ask({ title: 'Check the facts first', confirm: 'I checked it. Continue', body: <p>This is news or a sensitive topic. Read the source yourself, then write where you checked it. The note is saved with your name.</p>, input: { label: 'Source you checked', placeholder: 'For example: official press release and its link', required: true } });
      if (!note) return false;
      try { await api(`/orgs/${orgId}/posts/${post.id}/verify`, { body: { note } }); } catch (x) { toastError(x); return false; }
      return movePost(orgId, post, to, extra);
    }
    toastError(e);
    return false;
  }
}

export function PostEditor({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged?: () => void }) {
  return id ? <Inner key={id} id={id} onClose={onClose} onChanged={onChanged} /> : null;
}

function Inner({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged?: () => void }) {
  const { orgId, companies, can } = useSession();
  const d = useApi<Detail>(orgId && `/orgs/${orgId}/posts/${id}`);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tags, setTags] = useState('');
  const [tab, setTab] = useState<'write' | 'review' | 'versions'>('write');
  const [busy, setBusy] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [typedAt, setAt] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [comment, setComment] = useState('');
  const [copy, setCopy] = useState(false);
  const post = d.data?.post;
  const company = companies.find((c) => c.id === post?.workspaceId);
  const tz = company?.timezone ?? 'UTC';
  const at = typedAt ?? (post ? localTime(post.scheduledAt, tz) : '');

  useEffect(() => {
    if (post) setThumbs((t) => ({ ...t, ...Object.fromEntries(post.media.map((m) => [m.id, m.thumbUrl])) }));
  }, [post]);
  // Only a new version replaces what is typed: a plain refresh (a comment, a status change) must not wipe unsaved work.
  useEffect(() => {
    if (post) { setDraft(pick(post)); setTags(post.hashtags.join(' ')); }
  }, [post?.version]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAt(null); }, [post?.scheduledAt]);

  const now = useMemo(() => (draft ? { ...draft, hashtags: tags.split(/[\s,]+/).filter(Boolean).map((t) => (t.startsWith('#') ? t : `#${t}`)) } : null), [draft, tags]);
  const dirty = !!post && !!now && JSON.stringify(now) !== JSON.stringify(pick(post));
  const locked = !post || !can('content.write') || ['publishing', 'published', 'archived'].includes(post.status);
  const text = now ? composeCaption(now) : '';
  const limit = platform(now?.platform ?? '')?.captionLimit ?? 0;
  const set = (p: Partial<Draft>) => setDraft((x) => ({ ...x!, ...p }));
  const refresh = async () => { await d.reload(); onChanged?.(); };
  const run = async (key: string, fn: () => Promise<unknown>) => { setBusy(key); try { await fn(); } catch (e) { toastError(e); } finally { setBusy(null); } };

  const save = async (): Promise<boolean> => {
    if (!post || !now || !dirty) return true;
    try {
      const r = await api<{ sentBack: boolean }>(`/orgs/${orgId}/posts/${id}`, { method: 'PATCH', body: { ...now, linkUrl: now.linkUrl || null, version: post.version } });
      await refresh();
      toast(r.sentBack ? 'Saved. The text changed, so it needs approval again.' : 'Saved');
      return true;
    } catch (e) { toastError(e); return false; }
  };
  const close = async () => {
    if (dirty && !locked && (await ask({ title: 'Close without saving?', confirm: 'Discard changes', danger: true, body: <p>Your changes to this post are not saved.</p> })) === null) return;
    onClose();
  };
  const move = (to: PostStatus, extra: Record<string, unknown> = {}) => run(to, async () => {
    if (!(await save())) return;
    const fresh = (await api<Detail>(`/orgs/${orgId}/posts/${id}`)).post;
    if (await movePost(orgId!, fresh, to, extra)) { await refresh(); toast(({ approved: 'Approved', pending_approval: 'Sent for approval', scheduled: 'Scheduled', published: 'Marked as published', archived: 'Archived', draft: 'Back to draft' } as Record<string, string>)[to] ?? 'Done'); if (to === 'archived') onClose(); }
  });
  const rewrite = (section: Section, o: { instruction?: string; language?: string } = {}) => run(`ai-${section}`, async () => {
    const before = { draft, tags };
    const r = await api<{ value: string | string[]; meta: { provider: string } }>(`/orgs/${orgId}/posts/${id}/regenerate`, { body: { section, ...o, draft: { ...now, linkUrl: now!.linkUrl || null } } });
    if (section === 'hashtags') setTags((r.value as string[]).join(' ')); else set({ [section]: r.value });
    toast(`New ${section === 'imagePrompt' ? 'picture idea' : section} from ${r.meta.provider}. Nothing is saved yet.`, 'ok', { label: 'Undo', run: () => { setDraft(before.draft); setTags(before.tags); } });
  });
  const makeImage = () => run('image', async () => {
    const r = await api<{ asset: { id: string; thumbUrl: string } }>(`/orgs/${orgId}/workspaces/${post!.workspaceId}/images/generate`, { body: { prompt: now!.imagePrompt, width: 1080, height: 1350, style: 'photo' } });
    setThumbs((t) => ({ ...t, [r.asset.id]: r.asset.thumbUrl })); set({ mediaIds: [...now!.mediaIds, r.asset.id] });
  });
  const schedule = () => run('time', async () => {
    if (!at) return;
    const iso = fromLocal(at, tz);
    if (post!.status === 'approved') { if (await movePost(orgId!, post!, 'scheduled', { scheduledAt: iso })) toast('Scheduled'); }
    else { await api(`/orgs/${orgId}/posts/${id}`, { method: 'PATCH', body: { scheduledAt: iso } }); toast('Date saved'); }
    await refresh();
  });
  const requestChanges = async (rejected: boolean) => {
    const note = await ask({ title: rejected ? 'Reject this post?' : 'What should change?', confirm: rejected ? 'Reject' : 'Send back', danger: rejected, input: { label: rejected ? 'Reason' : 'Your note to the writer', required: true } });
    if (note) await move('draft', { note, rejected });
  };

  const st = post?.status;
  const ai = can('ai.use') && !locked;
  const Ai = ({ s }: { s: Section }) => ai ? <IconButton label={`Write a new ${s === 'imagePrompt' ? 'picture idea' : s} with AI`} disabled={!!busy} className="h-7 w-7 text-ai-600 dark:text-ai-300" onClick={() => rewrite(s)}>{busy === `ai-${s}` ? <RotateCcw className="animate-spin" /> : <Sparkles />}</IconButton> : null;

  return (
    <Modal open side onClose={close} title={<span className="flex min-w-0 items-center gap-2.5">{company && <CompanyMark company={company} size="sm" />}<span className="truncate" dir="auto">{post?.title ?? 'Post'}</span>{st && <PostStatusBadge status={st} />}</span>}
      footer={post && now && <>
        {can('content.write') && st !== 'archived' && <Button variant="ghost" onClick={() => move('archived')} className="mr-auto"><Archive className="h-4 w-4" /> Archive</Button>}
        {dirty && !locked && <Button variant="secondary" loading={busy === 'save'} onClick={() => run('save', save)}>Save</Button>}
        {st === 'idea' && <Button onClick={() => move('draft')} loading={busy === 'draft'}>Start writing</Button>}
        {(st === 'draft' || st === 'generated') && can('content.write') && <Button loading={busy === 'pending_approval'} onClick={() => move('pending_approval')}><Send className="h-4 w-4" /> Send for approval</Button>}
        {st === 'pending_approval' && can('content.approve') && <><Button variant="ghost" onClick={() => requestChanges(true)}>Reject</Button><Button variant="secondary" onClick={() => requestChanges(false)}>Ask for changes</Button><Button loading={busy === 'approved'} onClick={() => move('approved')}><CheckCircle2 className="h-4 w-4" /> Approve</Button></>}
        {(st === 'approved' || st === 'scheduled' || st === 'failed') && can('content.schedule') && <><Button variant="secondary" onClick={() => navigator.clipboard.writeText(text).then(() => toast('Text copied'))}><ClipboardCopy className="h-4 w-4" /> Copy text</Button><Button variant="secondary" onClick={async () => { const u = await ask({ title: 'Did you publish it?', confirm: 'Mark as published', body: <p>Orbit did not post this for you. Publish it on the platform first, then confirm here.</p>, input: { label: 'Link to the post (optional)', placeholder: 'https://' } }); if (u !== null) await move('published', { publishedUrl: u }); }}>I published it</Button></>}
      </>}>
      {d.error && <Alert tone="red">{d.error}</Alert>}
      {!post || !now ? !d.error && <Skeleton className="h-96" /> : (
        <div className="grid gap-6 md:grid-cols-[1fr_17rem]">
          <div className="min-w-0">
            <Tabs value={tab} onChange={setTab} tabs={[{ id: 'write', label: 'Write' }, { id: 'review', label: `Review${d.data!.reviews.length ? ` (${d.data!.reviews.length})` : ''}` }, { id: 'versions', label: 'Versions' }]} />
            {post.error && <Alert tone="red" title="Something went wrong">{post.error}</Alert>}
            {tab === 'write' && (
              <div className="space-y-4">
                {post.flags.length > 0 && <Flags flags={post.flags} />}
                {post.sensitive && (post.humanVerifiedAt ? <p className="flex items-center gap-2 text-[13px] text-emerald-700 dark:text-emerald-300"><ShieldCheck className="h-4 w-4" /> Facts checked {timeAgo(post.humanVerifiedAt)}</p> : <p className="text-[13px] text-amber-800 dark:text-amber-200">A person must check the source before approval.</p>)}
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Platform"><Select disabled={locked} value={now.platform} onChange={(e) => set({ platform: e.target.value })}>{PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
                  <Field label="Type"><Select disabled={locked} value={now.contentType} onChange={(e) => set({ contentType: e.target.value })}>{CONTENT_TYPES.map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}</Select></Field>
                  <Field label="Language"><Select disabled={locked} value={now.language} onChange={(e) => set({ language: e.target.value })}>{[...new Set([now.language, ...LANGUAGES])].map((l) => <option key={l}>{l}</option>)}</Select></Field>
                </div>
                {([['title', 'Title'], ['hook', 'First line']] as const).map(([k, l]) => <div key={k} className="relative"><Field label={l}><Input disabled={locked} {...textDir(now[k])} value={now[k] ?? ''} onChange={(e) => set({ [k]: e.target.value })} /></Field><span className="absolute right-0 top-[-5px]"><Ai s={k} /></span></div>)}
                <div className="relative">
                  <Field label="Caption"><Textarea disabled={locked} {...textDir(now.caption)} className="min-h-52 leading-relaxed" value={now.caption} onChange={(e) => set({ caption: e.target.value })} /></Field>
                  <span className="absolute right-0 top-[-5px]"><Ai s="caption" /></span>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    {ai && ['Shorter', 'Simpler words', 'More detail'].map((x) => <button key={x} type="button" disabled={!!busy} onClick={() => rewrite('caption', { instruction: x })} className="font-medium text-ai-700 hover:underline disabled:opacity-50 dark:text-ai-300">{x}</button>)}
                    {ai && LANGUAGES.filter((l) => l !== now.language).map((l) => <button key={l} type="button" disabled={!!busy} onClick={() => rewrite('caption', { language: l })} className="flex items-center gap-1 font-medium text-ai-700 hover:underline disabled:opacity-50 dark:text-ai-300"><Languages className="h-3 w-3" />{l}</button>)}
                    <span className={cn('ml-auto tabular-nums', text.length > limit ? 'font-medium text-red-700 dark:text-red-300' : 'text-zinc-500')}>{text.length.toLocaleString()} of {limit.toLocaleString()}</span>
                  </div>
                </div>
                <div className="relative"><Field label="Call to action"><Input disabled={locked} {...textDir(now.cta)} value={now.cta ?? ''} onChange={(e) => set({ cta: e.target.value })} /></Field><span className="absolute right-0 top-[-5px]"><Ai s="cta" /></span></div>
                <div className="relative"><Field label="Hashtags"><Input disabled={locked} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="#ClaimDenials #MedicalBilling" /></Field><span className="absolute right-0 top-[-5px]"><Ai s="hashtags" /></span></div>
                <Field label="Link"><Input disabled={locked} type="url" placeholder="https://" value={now.linkUrl ?? ''} onChange={(e) => set({ linkUrl: e.target.value })} /></Field>
                <div className="relative"><Field label="Picture idea"><Textarea disabled={locked} className="min-h-16" value={now.imagePrompt ?? ''} onChange={(e) => set({ imagePrompt: e.target.value })} /></Field><span className="absolute right-0 top-[-5px]"><Ai s="imagePrompt" /></span>
                  {ai && (now.imagePrompt?.length ?? 0) > 2 && <Button className="mt-2" size="sm" variant="secondary" loading={busy === 'image'} onClick={makeImage}>{busy !== 'image' && <Sparkles className="h-4 w-4" />} Make this picture</Button>}</div>
              </div>
            )}
            {tab === 'review' && (
              <div className="space-y-4">
                {d.data!.reviews.length === 0 && <p className="text-sm text-zinc-500">No comments yet.</p>}
                <ul className="space-y-3">{d.data!.reviews.map((r) => <li key={r.id} className="text-sm"><span className="font-medium">{r.name ?? 'Someone'}</span> <span className="text-zinc-500">{REVIEW[r.kind] ?? r.kind}, {timeAgo(r.created_at)}</span>{r.body && <p dir="auto" className="mt-1 whitespace-pre-wrap rounded-lg bg-zinc-100 px-3 py-2 dark:bg-ink-800">{r.body}</p>}</li>)}</ul>
                {(can('content.write') || can('content.approve')) && <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run('comment', async () => { await api(`/orgs/${orgId}/posts/${id}/comments`, { body: { body: comment } }); setComment(''); await d.reload(); }); }}><Textarea aria-label="Comment" required dir="auto" placeholder="Write a comment for the team" value={comment} onChange={(e) => setComment(e.target.value)} /><Button type="submit" size="sm" variant="secondary" loading={busy === 'comment'}>Add comment</Button></form>}
              </div>
            )}
            {tab === 'versions' && <ul className="divide-y divide-zinc-100 dark:divide-ink-800">{d.data!.versions.map((v) => <li key={v.version} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span>Version {v.version}{v.note && `: ${v.note}`}<span className="block text-xs text-zinc-500">{v.name ?? 'Orbit'}, {timeAgo(v.created_at)}</span></span>{v.version !== post.version && !locked && <Button size="sm" variant="ghost" onClick={() => run('back', async () => { await api(`/orgs/${orgId}/posts/${id}/rollback`, { body: { version: v.version } }); await refresh(); toast('Older version restored'); })}><Undo2 className="h-4 w-4" /> Restore</Button>}</li>)}</ul>}
          </div>

          <div className="space-y-5">
            <PostPreview text={text} name={company?.name ?? ''} mark={company && <CompanyMark company={company} size="sm" />} images={now.mediaIds.map((m) => thumbs[m]).filter(Boolean)} />
            {!locked && (
              <div className="space-y-2">
                {now.mediaIds.length > 0 && <div className="flex flex-wrap gap-1.5">{now.mediaIds.map((m) => <span key={m} className="relative"><img src={thumbs[m]} alt="" className="h-12 w-12 rounded-md object-cover" /><button type="button" aria-label="Remove picture" onClick={() => set({ mediaIds: now.mediaIds.filter((x) => x !== m) })} className="absolute -right-1 -top-1 rounded-full bg-ink-900 p-0.5 text-white"><X className="h-3 w-3" /></button></span>)}</div> /* eslint-disable-line @next/next/no-img-element */}
                <Button size="sm" variant="secondary" className="w-full" onClick={() => setPicker(true)}><ImagePlus className="h-4 w-4" /> Add a picture</Button>
                {post.designId && <Link href={`/carousels/${post.designId}?post=${post.id}`} className="block"><Button size="sm" variant="secondary" className="w-full"><GalleryHorizontalEnd className="h-4 w-4" /> Open the carousel</Button></Link>}
              </div>
            )}
            {!['published', 'publishing', 'archived', 'idea'].includes(post.status) && can('content.write') && (
              <div className="space-y-2">
                <Field label={post.status === 'approved' || post.status === 'scheduled' ? 'Publish time' : 'Planned time'} hint={`${tz.replace('_', ' ')} time`}><Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></Field>
                {at && at !== localTime(post.scheduledAt, tz) || (post.status === 'approved' && at) ? <Button size="sm" className="w-full" loading={busy === 'time'} onClick={schedule}>{post.status === 'approved' ? 'Schedule' : 'Save the date'}</Button> : null}
                {post.scheduledAt && <p className="text-xs text-zinc-500 dark:text-zinc-400">{when(post.scheduledAt, 'Asia/Karachi')} in Pakistan<br />{when(post.scheduledAt, 'America/New_York')} in New York</p>}
              </div>
            )}
            {post.status === 'published' && <p className="text-[13px] text-zinc-600 dark:text-zinc-400">Published {when(post.publishedAt, tz)}.{post.publishedUrl && <> <a href={post.publishedUrl} target="_blank" rel="noreferrer" className="font-medium text-brand-700 hover:underline dark:text-brand-300">Open the post</a></>}</p>}
            {post.status === 'archived' && can('content.write') && <Button size="sm" variant="secondary" onClick={() => move('draft')}>Bring back as a draft</Button>}
            {can('content.write') && <Button size="sm" variant="ghost" onClick={() => setCopy(true)}><Copy className="h-4 w-4" /> Copy or repeat</Button>}
            {post.aiMeta?.model && <p className="text-xs text-zinc-500 dark:text-zinc-400">Written by {post.aiMeta.provider ?? 'AI'} ({post.aiMeta.model}).</p>}
          </div>
        </div>
      )}
      {post && <MediaPicker open={picker} onClose={() => setPicker(false)} workspaceId={post.workspaceId} onPick={(a) => { setThumbs((t) => ({ ...t, [a.id]: a.thumbUrl ?? a.url })); set({ mediaIds: [...new Set([...now!.mediaIds, a.id])] }); setPicker(false); }} />}
      {copy && post && <CopyDialog post={post} onClose={() => setCopy(false)} onDone={() => { setCopy(false); onChanged?.(); }} />}
    </Modal>
  );
}

function CopyDialog({ post, onClose, onDone }: { post: Post; onClose: () => void; onDone: () => void }) {
  const { orgId } = useSession();
  const [to, setTo] = useState<string[]>([]);
  const [repeat, setRepeat] = useState(false);
  const [every, setEvery] = useState('week');
  const [times, setTimes] = useState(4);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const r = await api<{ posts: unknown[] }>(`/orgs/${orgId}/posts/${post.id}/duplicate`, { body: { ...(to.length ? { platforms: to } : {}), ...(repeat ? { repeat: { every, times } } : {}) } });
      toast(`${r.posts.length} new ${r.posts.length === 1 ? 'draft' : 'drafts'}. Each one needs its own approval.`); onDone();
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Copy or repeat" size="sm" footer={<Button loading={busy} onClick={go}>Make copies</Button>}>
      <fieldset><legend className="mb-2 text-[13px] font-medium">Copy to</legend><div className="grid grid-cols-2 gap-1.5">{PLATFORMS.filter((p) => p.id !== post.platform).map((p) => <label key={p.id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-600" checked={to.includes(p.id)} onChange={(e) => setTo(e.target.checked ? [...to, p.id] : to.filter((x) => x !== p.id))} />{p.name}</label>)}</div><p className="mt-2 text-xs text-zinc-500">With nothing chosen, the copy stays on the same platform.</p></fieldset>
      <div className="mt-5 space-y-3"><Switch label="Repeat on later dates" checked={repeat} disabled={!post.scheduledAt} hint={post.scheduledAt ? undefined : 'Give the post a date first.'} onChange={setRepeat} />
        {repeat && <div className="grid grid-cols-2 gap-3"><Field label="Every"><Select value={every} onChange={(e) => setEvery(e.target.value)}><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option></Select></Field><Field label="How many times"><Input type="number" min={1} max={52} value={times} onChange={(e) => setTimes(Number(e.target.value))} /></Field></div>}</div>
    </Modal>
  );
}
