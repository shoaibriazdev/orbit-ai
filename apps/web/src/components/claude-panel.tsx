'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Fragment, type ReactNode } from 'react';
import { Check, Film, ImageIcon, Loader2, MessageSquarePlus, RefreshCw, Send, Sparkles, X, XCircle } from 'lucide-react';
import { MediaPicker, type Asset } from './media-picker';
import { Alert, Button, IconButton, Select, Textarea, cn } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

interface Status { available: boolean; installed: boolean; loggedIn: boolean; reason: string | null; ownerOnly?: boolean; full?: boolean }
type Item =
  | { kind: 'you'; text: string }
  | { kind: 'claude'; text: string; live?: boolean }
  | { kind: 'tool'; id: string; name: string; state: 'busy' | 'ok' | 'failed' }
  | { kind: 'note'; text: string; error?: boolean }
  | { kind: 'confirm'; id: string; postId: string; action: 'approve' | 'schedule' | 'verify'; scheduledAt?: string; reason: string; state: 'open' | 'busy' | 'done' | 'no'; result?: string };

const LABEL: Record<string, string> = {
  list_companies: 'Looking at your companies', get_company: 'Reading the company profile', list_posts: 'Looking at posts', get_post: 'Reading a post',
  create_post: 'Writing a draft', update_post: 'Editing a post', change_post_status: 'Changing a post status', comment_on_post: 'Adding a comment',
  start_campaign: 'Starting a campaign', get_campaign: 'Checking the campaign', make_carousel: 'Making a carousel', make_image: 'Making a picture',
  find_free_images: 'Searching free pictures', import_free_image: 'Saving a free picture', list_media: 'Looking at media', upload_media: 'Uploading a file',
  list_trends_and_news: 'Reading trends and news', draft_from_story: 'Drafting from a story', dashboard: 'Reading the dashboard', notifications: 'Reading notifications', list_campaigns: 'Looking at campaigns',
  search_orbit: 'Searching Orbit', rewrite_post_part: 'Rewriting with AI', copy_post: 'Copying a post', move_posts: 'Moving posts in the calendar', edit_image: 'Editing a picture',
  add_company_fact: 'Saving a company fact', add_news_source: 'Adding a news source', open_page: 'Opening a page', remove_item: 'Removing to the archive', edit_video: 'Editing a video', look_at_video: 'Looking at the video', look_at_picture: 'Looking at the picture', WebSearch: 'Searching the web', WebFetch: 'Reading a web page', Bash: 'Running a command', Read: 'Reading a file', Write: 'Writing a file', Edit: 'Changing a file', Glob: 'Looking for files', Grep: 'Searching in files', make_shorts: 'Making short clips', transcribe_video: 'Listening to a video', make_voiceover: 'Making a voiceover',
  list_voices: 'Checking voices', check_job: 'Checking the video job', list_automations: 'Looking at rules', create_automation: 'Making a rule', update_automation: 'Changing a rule', restore_item: 'Restoring from the archive', list_removed: 'Looking in the archive', ask_to_confirm: 'Asking you to confirm',
};
const KEY = 'orbit-claude-session';
const ITEMS = 'orbit-claude-items';
const PAGES: Record<string, string> = {
  overview: '/overview', content: '/content', calendar: '/calendar', approvals: '/approvals', queue: '/queue', generate: '/generate', carousels: '/carousels', images: '/images',
  media: '/media', trends: '/trends', news: '/trends?tab=news', analytics: '/analytics', brand: '/brand', companies: '/companies', accounts: '/accounts',
  'api-management': '/api-management', team: '/team', activity: '/activity', settings: '/settings', video: '/video', reels: '/reels', voice: '/voice', automation: '/automation',
};
const ACTION_LABEL = { approve: 'Approve', schedule: 'Schedule', verify: 'Mark source as checked' } as const;

/** Answers come as simple Markdown. Bold, code and headings are shown as text styles; nothing is run as HTML. */
function inline(line: string): ReactNode[] {
  return line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong>
      : part.startsWith('`') && part.endsWith('`') && part.length > 2 ? <code key={i} className="rounded bg-zinc-200 px-1 text-[0.9em] dark:bg-ink-700">{part.slice(1, -1)}</code>
        : <Fragment key={i}>{part}</Fragment>);
}
function Rich({ text }: { text: string }) {
  return <>{text.split('\n').map((l, i) => {
    const h = /^#{1,4}\s+(.*)$/.exec(l);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(l);
    return <Fragment key={i}>{i > 0 && '\n'}{h ? <strong>{inline(h[1])}</strong> : bullet ? <>{'• '}{inline(bullet[1])}</> : inline(l)}</Fragment>;
  })}</>;
}

/** The Claude panel: chat with the Claude Code on this PC, which works in Orbit with Orbit's own tools. */
export function ClaudePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { orgId, companyId, company, companies, setCompanyId, can } = useSession();
  const router = useRouter();
  const [status, setStatus] = useState<Status | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const [picker, setPicker] = useState<null | 'video' | 'image'>(null);
  const attach = (a: Asset) => {
    setPicker(null);
    setText((t) => `${t.trim() ? `${t.trim()}\n` : ''}[Attached ${a.kind}: ${a.filename}, mediaId ${a.id}]\n`);
  };
  useEffect(() => { // a page asked to open the assistant with a message ready
    const fill = (e: Event) => { const t = (e as CustomEvent<{ text?: string }>).detail?.text; if (t) setText(t); };
    window.addEventListener('orbit-assistant', fill);
    return () => window.removeEventListener('orbit-assistant', fill);
  }, []);
  const stop = useRef<AbortController | null>(null);
  const [mode, setMode] = useState<'full' | 'orbit'>('full');
  const [model, setModel] = useState<'default' | 'opus' | 'sonnet' | 'haiku'>('default');
  useEffect(() => {
    const m = localStorage.getItem('orbit-claude-mode'); if (m === 'full' || m === 'orbit') setMode(m);
    const d = localStorage.getItem('orbit-claude-model'); if (d === 'default' || d === 'opus' || d === 'sonnet' || d === 'haiku') setModel(d);
  }, []);
  const pickMode = (v: 'full' | 'orbit') => { setMode(v); localStorage.setItem('orbit-claude-mode', v); };
  const pickModel = (v: typeof model) => { setModel(v); localStorage.setItem('orbit-claude-model', v); };
  const fullNow = !!status?.full && mode === 'full';

  const check = async () => {
    setStatus(null);
    try { setStatus(await api<Status>(`/orgs/${orgId}/claude-local/status`)); } catch (e) { setStatus({ available: false, installed: false, loggedIn: false, reason: (e as Error).message }); }
  };
  useEffect(() => { if (open && orgId && !status) void check(); }, [open, orgId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // the chat stays after a page reload, until New chat
    setSession(sessionStorage.getItem(KEY));
    try { const saved = JSON.parse(sessionStorage.getItem(ITEMS) ?? '[]'); if (Array.isArray(saved)) setItems(saved); } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    if (items.length) sessionStorage.setItem(ITEMS, JSON.stringify(items.slice(-200).map((it) => (it.kind === 'claude' ? { ...it, live: false } : it.kind === 'tool' && it.state === 'busy' ? { ...it, state: 'failed' } : it))));
  }, [items]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [items]);

  const add = (i: Item) => setItems((x) => [...x, i]);
  const send = async () => {
    const message = text.trim();
    if (!message || busy || !orgId) return;
    setText(''); setBusy(true); add({ kind: 'you', text: message });
    const ctrl = new AbortController();
    stop.current = ctrl;
    try {
      const res = await fetch(`/api/orgs/${orgId}/claude-local/chat`, {
        method: 'POST', credentials: 'same-origin', signal: ctrl.signal,
        headers: { 'x-aisos-csrf': '1', 'content-type': 'application/json' },
        body: JSON.stringify({ message, sessionId: session ?? undefined, workspaceId: companyId ?? undefined, mode, model }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => null);
        throw new Error(j?.error?.message ?? `Orbit answered ${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
          if (!chunk.startsWith('data: ')) continue;
          const e = JSON.parse(chunk.slice(6));
          if (e.type === 'session' && e.id) { setSession(e.id); sessionStorage.setItem(KEY, e.id); }
          if (e.type === 'text') add({ kind: 'claude', text: e.text });
          if (e.type === 'delta') setItems((x) => { // the words appear while Claude writes them
            const last = x[x.length - 1];
            return last?.kind === 'claude' && last.live ? [...x.slice(0, -1), { ...last, text: last.text + e.text }] : [...x, { kind: 'claude', text: e.text, live: true }];
          });
          if (e.type === 'text_final') setItems((x) => {
            const i = x.map((it) => it.kind === 'claude' && it.live).lastIndexOf(true);
            return i >= 0 ? x.map((it, j) => (j === i ? { kind: 'claude', text: e.text } : it)) : [...x, { kind: 'claude', text: e.text }];
          });
          if (e.type === 'note') add({ kind: 'note', text: e.text });
          if (e.type === 'tool') setItems((x) => [...x.map((it) => (it.kind === 'claude' && it.live ? { ...it, live: false } : it)), { kind: 'tool', id: e.id, name: e.name, state: 'busy' }]);
          if (e.type === 'tool' && e.name === 'open_page' && e.input) {
            const inp = e.input as { page: string; postId?: string; carouselId?: string; company?: string };
            const target = inp.company ? companies.find((c) => c.id === inp.company || c.name.toLowerCase().includes(inp.company!.toLowerCase())) : undefined;
            if (target && target.id !== companyId) setCompanyId(target.id);
            const path = inp.postId ? `/${inp.page === 'approvals' ? 'approvals' : 'content'}?post=${inp.postId}` : inp.carouselId ? `/carousels/${inp.carouselId}` : PAGES[inp.page];
            if (path) router.push(path);
          }
          if (e.type === 'tool' && e.name === 'ask_to_confirm' && e.input) add({ kind: 'confirm', id: e.id, ...e.input, reason: e.input.reason ?? '', state: 'open' });
          if (e.type === 'tool_done') setItems((x) => x.map((it) => (it.kind === 'tool' && it.id === e.id ? { ...it, state: e.ok ? 'ok' : 'failed' } : it)));
          if (e.type === 'done' && e.error) add({ kind: 'note', text: e.error, error: true });
        }
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') add({ kind: 'note', text: (e as Error).message, error: true });
    } finally {
      setItems((x) => x.map((it) => (it.kind === 'tool' && it.state === 'busy' ? { ...it, state: 'failed' } : it.kind === 'claude' && it.live ? { ...it, live: false } : it)));
      setBusy(false); stop.current = null;
    }
  };
  const decide = async (it: Extract<Item, { kind: 'confirm' }>, yes: boolean) => {
    const set = (patch: Partial<typeof it>) => setItems((x) => x.map((y) => (y.kind === 'confirm' && y.id === it.id ? { ...y, ...patch } : y)));
    if (!yes) { set({ state: 'no', result: 'Not done.' }); return; }
    set({ state: 'busy' });
    try {
      if (it.action === 'verify') await api(`/orgs/${orgId}/posts/${it.postId}/verify`, { body: { note: it.reason || 'Checked from the Orbit AI Assistant' } });
      else await api(`/orgs/${orgId}/posts/${it.postId}/transition`, { body: { to: it.action === 'approve' ? 'approved' : 'scheduled', ...(it.scheduledAt ? { scheduledAt: it.scheduledAt } : {}) } });
      set({ state: 'done', result: it.action === 'approve' ? 'Approved by you.' : it.action === 'schedule' ? 'Scheduled by you.' : 'Marked as checked by you.' });
    } catch (e) { set({ state: 'open', result: (e as Error).message }); }
  };
  const fresh = () => { setItems([]); setSession(null); sessionStorage.removeItem(KEY); sessionStorage.removeItem(ITEMS); };

  if (!open) return null;
  return (
    <aside aria-label="Orbit AI Assistant" className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-zinc-200 bg-white shadow-pop dark:border-ink-700 dark:bg-ink-900">
      <div className="flex h-16 shrink-0 items-center gap-2 border-b border-zinc-200 px-4 dark:border-ink-700">
        <h2 className="flex flex-1 items-center gap-2 font-semibold"><Sparkles className="h-4 w-4 text-brand-600" /> Orbit AI Assistant</h2>
        <IconButton label="New chat" onClick={fresh} disabled={busy}><MessageSquarePlus /></IconButton>
        <IconButton label="Close the assistant" onClick={onClose}><X /></IconButton>
      </div>
      <div className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-sm">
        {!status ? <p className="flex items-center gap-2 text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Starting the assistant…</p>
          : !status.available ? (
            <Alert tone="amber" title={status.ownerOnly ? 'Only for the owner' : status.installed ? 'Sign in to Claude Code' : 'The assistant is not available here'}
              action={!status.ownerOnly && <Button size="sm" variant="secondary" onClick={() => void check()}><RefreshCw className="h-3.5 w-3.5" /> Check again</Button>}>
              <p>{status.reason}</p>
              {status.installed && !status.loggedIn && <p className="mt-2">It opens your browser once. Sign in with your Claude account, then press Check again. No API key is needed.</p>}
            </Alert>
          ) : items.length === 0 ? (
            <div className="space-y-2 text-zinc-600 dark:text-zinc-400">
              {fullNow
                ? <p className="rounded-lg bg-brand-50 px-3 py-2 text-brand-800 dark:bg-brand-950/40 dark:text-brand-200"><strong>Full mode on this PC.</strong> Like Claude itself, it can also make and change files and run programs (FFmpeg, Python) in its work folder, so it can edit videos and pictures, write documents and more. It never deletes; it moves things to an archive folder.</p>
                : <p className="rounded-lg bg-zinc-100 px-3 py-2 dark:bg-ink-800">{status.full ? 'Orbit only: it works with Orbit\'s tools and the web. Choose Full below for files and programs.' : 'Opened through the website, so it works with Orbit\'s tools and the web only. Open Orbit on the PC itself (http://localhost:3000) for full mode with files and programs.'}</p>}
              <p>Tell the assistant what to do{company ? ` for ${company.name}` : ''}. It works in Orbit with Orbit's own tools, and it can search the web.</p>
              <p>For example: “Is hafte ke liye 3 LinkedIn post ke draft bana do” or “Aaj ke trends se ek post likho”.</p>
              <p>To show it a picture, press <strong>Add picture</strong>. For video: press <strong>Add video</strong>, choose or upload the raw video, and write how to edit it, for example “Reel bana do, umm aaa hata do, Urdu captions, shuru mein title”.</p>
              <p className="text-xs">It can write and edit drafts, but approving, scheduling and publishing stay with you. It runs on Claude Code on this PC, with your own Claude plan.</p>
            </div>
          ) : items.map((it, i) => (
            it.kind === 'you' ? <p key={i} className="ml-8 whitespace-pre-wrap rounded-xl bg-brand-600 px-3 py-2 text-white">{it.text}</p>
              : it.kind === 'claude' ? <p key={i} className="mr-4 whitespace-pre-wrap rounded-xl bg-zinc-100 px-3 py-2 dark:bg-ink-800"><Rich text={it.text} /></p>
                : it.kind === 'tool' ? (
                  <p key={i} className="flex items-center gap-2 text-xs text-zinc-500">
                    {it.state === 'busy' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : it.state === 'ok' ? <Check className="h-3.5 w-3.5 text-green-600" /> : <XCircle className="h-3.5 w-3.5 text-red-600" />}
                    {LABEL[it.name] ?? it.name}
                  </p>
                ) : it.kind === 'confirm' ? (
                  <div key={i} className="rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-700 dark:bg-amber-950/40">
                    <p className="font-medium">{ACTION_LABEL[it.action]} this post?{it.scheduledAt ? ` (${new Date(it.scheduledAt).toLocaleString()})` : ''}</p>
                    {it.reason && <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{it.reason}</p>}
                    {it.result && <p className="mt-1 text-xs">{it.result}</p>}
                    {(it.state === 'open' || it.state === 'busy') && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button size="sm" loading={it.state === 'busy'} disabled={!can(it.action === 'verify' ? 'content.verify' : it.action === 'approve' ? 'content.approve' : 'content.schedule')} onClick={() => void decide(it, true)}>{ACTION_LABEL[it.action]}</Button>
                        <Button size="sm" variant="ghost" disabled={it.state === 'busy'} onClick={() => void decide(it, false)}>Not now</Button>
                        <Button size="sm" variant="ghost" onClick={() => router.push(`/content?post=${it.postId}`)}>Open the post</Button>
                      </div>
                    )}
                  </div>
                ) : <p key={i} className={cn('text-xs', it.error ? 'text-red-600 dark:text-red-400' : 'text-zinc-500')}>{it.text}</p>
          ))}
        {busy && <p className="flex items-center gap-2 text-xs text-zinc-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Working…</p>}
        <div ref={end} />
      </div>
      <form className="shrink-0 border-t border-zinc-200 p-3 dark:border-ink-700" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        {status?.available && (
          <div className="mb-2 flex gap-2">
            <Select aria-label="Mode" className="h-8 flex-1 py-0 text-xs" value={status.full ? mode : 'orbit'} disabled={busy || !status.full} onChange={(e) => pickMode(e.target.value as 'full' | 'orbit')}>
              <option value="full">Full: files, programs, web, Orbit</option>
              <option value="orbit">Orbit only: Orbit tools and web</option>
            </Select>
            <Select aria-label="Model" className="h-8 w-36 py-0 text-xs" value={model} disabled={busy} onChange={(e) => pickModel(e.target.value as typeof model)}>
              <option value="default">Model: your default</option>
              <option value="opus">Opus (smartest)</option>
              <option value="sonnet">Sonnet (balanced)</option>
              <option value="haiku">Haiku (fastest)</option>
            </Select>
          </div>
        )}
        <Textarea aria-label="Message to the assistant" className="min-h-20" value={text} disabled={!status?.available} maxLength={20000}
          placeholder={status?.available ? 'Ask Orbit AI Assistant' : ''} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
        <div className="mt-2 flex justify-end gap-2">
          {companyId && <div className="mr-auto flex gap-1">
            <Button type="button" size="sm" variant="ghost" disabled={!status?.available || busy} onClick={() => setPicker('image')}><ImageIcon className="h-3.5 w-3.5" /> Add picture</Button>
            <Button type="button" size="sm" variant="ghost" disabled={!status?.available || busy} onClick={() => setPicker('video')}><Film className="h-3.5 w-3.5" /> Add video</Button>
          </div>}
          {busy && <Button type="button" size="sm" variant="ghost" onClick={() => stop.current?.abort()}>Stop</Button>}
          <Button type="submit" size="sm" disabled={!status?.available || busy || !text.trim()}><Send className="h-3.5 w-3.5" /> Send</Button>
        </div>
      </form>
      {companyId && <MediaPicker open={picker !== null} onClose={() => setPicker(null)} workspaceId={companyId} kind={picker ?? 'image'} title={picker === 'video' ? 'Choose or upload a video' : 'Choose or upload a picture'} onPick={attach} />}
    </aside>
  );
}
