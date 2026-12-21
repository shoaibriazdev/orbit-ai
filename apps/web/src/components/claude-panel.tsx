'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, MessageSquarePlus, RefreshCw, Send, X, XCircle } from 'lucide-react';
import { Alert, Button, IconButton, Textarea, cn } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

interface Status { available: boolean; installed: boolean; loggedIn: boolean; reason: string | null; ownerOnly?: boolean }
type Item =
  | { kind: 'you'; text: string }
  | { kind: 'claude'; text: string }
  | { kind: 'tool'; id: string; name: string; state: 'busy' | 'ok' | 'failed' }
  | { kind: 'note'; text: string; error?: boolean };

const LABEL: Record<string, string> = {
  list_companies: 'Looking at your companies', get_company: 'Reading the company profile', list_posts: 'Looking at posts', get_post: 'Reading a post',
  create_post: 'Writing a draft', update_post: 'Editing a post', change_post_status: 'Changing a post status', comment_on_post: 'Adding a comment',
  start_campaign: 'Starting a campaign', get_campaign: 'Checking the campaign', make_carousel: 'Making a carousel', make_image: 'Making a picture',
  find_free_images: 'Searching free pictures', import_free_image: 'Saving a free picture', list_media: 'Looking at media', upload_media: 'Uploading a file',
  list_trends_and_news: 'Reading trends and news', draft_from_story: 'Drafting from a story',
};
const KEY = 'orbit-claude-session';

/** The Claude panel: chat with the Claude Code on this PC, which works in Orbit with Orbit's own tools. */
export function ClaudePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { orgId, companyId, company } = useSession();
  const [status, setStatus] = useState<Status | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const stop = useRef<AbortController | null>(null);

  const check = async () => {
    setStatus(null);
    try { setStatus(await api<Status>(`/orgs/${orgId}/claude-local/status`)); } catch (e) { setStatus({ available: false, installed: false, loggedIn: false, reason: (e as Error).message }); }
  };
  useEffect(() => { if (open && orgId && !status) void check(); }, [open, orgId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSession(sessionStorage.getItem(KEY)); }, []);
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
        body: JSON.stringify({ message, sessionId: session ?? undefined, workspaceId: companyId ?? undefined }),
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
          if (e.type === 'note') add({ kind: 'note', text: e.text });
          if (e.type === 'tool') add({ kind: 'tool', id: e.id, name: e.name, state: 'busy' });
          if (e.type === 'tool_done') setItems((x) => x.map((it) => (it.kind === 'tool' && it.id === e.id ? { ...it, state: e.ok ? 'ok' : 'failed' } : it)));
          if (e.type === 'done' && e.error) add({ kind: 'note', text: e.error, error: true });
        }
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') add({ kind: 'note', text: (e as Error).message, error: true });
    } finally {
      setItems((x) => x.map((it) => (it.kind === 'tool' && it.state === 'busy' ? { ...it, state: 'failed' } : it)));
      setBusy(false); stop.current = null;
    }
  };
  const fresh = () => { setItems([]); setSession(null); sessionStorage.removeItem(KEY); };

  if (!open) return null;
  return (
    <aside aria-label="Claude" className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-zinc-200 bg-white shadow-pop dark:border-ink-700 dark:bg-ink-900">
      <div className="flex h-16 shrink-0 items-center gap-2 border-b border-zinc-200 px-4 dark:border-ink-700">
        <h2 className="flex-1 font-semibold">Claude</h2>
        <IconButton label="New chat" onClick={fresh} disabled={busy}><MessageSquarePlus /></IconButton>
        <IconButton label="Close Claude" onClick={onClose}><X /></IconButton>
      </div>
      <div className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-sm">
        {!status ? <p className="flex items-center gap-2 text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Looking for Claude Code on this PC…</p>
          : !status.available ? (
            <Alert tone="amber" title={status.ownerOnly ? 'Only for the owner' : status.installed ? 'Sign in to Claude Code' : 'Claude is not available here'}
              action={!status.ownerOnly && <Button size="sm" variant="secondary" onClick={() => void check()}><RefreshCw className="h-3.5 w-3.5" /> Check again</Button>}>
              <p>{status.reason}</p>
              {status.installed && !status.loggedIn && <p className="mt-2">It opens your browser once. Sign in with your Claude account, then press Check again. No API key is needed.</p>}
            </Alert>
          ) : items.length === 0 ? (
            <div className="space-y-2 text-zinc-600 dark:text-zinc-400">
              <p>Tell Claude what to do{company ? ` for ${company.name}` : ''}. It uses your own Claude plan and works in Orbit with Orbit's tools.</p>
              <p>For example: “Is hafte ke liye 3 LinkedIn post ke draft bana do” or “Aaj ke trends se ek post likho”.</p>
              <p className="text-xs">Claude can write and edit drafts, but approving, scheduling and publishing stay with you.</p>
            </div>
          ) : items.map((it, i) => (
            it.kind === 'you' ? <p key={i} className="ml-8 whitespace-pre-wrap rounded-xl bg-brand-600 px-3 py-2 text-white">{it.text}</p>
              : it.kind === 'claude' ? <p key={i} className="mr-4 whitespace-pre-wrap rounded-xl bg-zinc-100 px-3 py-2 dark:bg-ink-800">{it.text}</p>
                : it.kind === 'tool' ? (
                  <p key={i} className="flex items-center gap-2 text-xs text-zinc-500">
                    {it.state === 'busy' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : it.state === 'ok' ? <Check className="h-3.5 w-3.5 text-green-600" /> : <XCircle className="h-3.5 w-3.5 text-red-600" />}
                    {LABEL[it.name] ?? it.name}
                  </p>
                ) : <p key={i} className={cn('text-xs', it.error ? 'text-red-600 dark:text-red-400' : 'text-zinc-500')}>{it.text}</p>
          ))}
        {busy && <p className="flex items-center gap-2 text-xs text-zinc-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Claude is working…</p>}
        <div ref={end} />
      </div>
      <form className="shrink-0 border-t border-zinc-200 p-3 dark:border-ink-700" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <Textarea aria-label="Message to Claude" className="min-h-20" value={text} disabled={!status?.available} maxLength={4000}
          placeholder={status?.available ? 'Message Claude' : ''} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
        <div className="mt-2 flex justify-end gap-2">
          {busy && <Button type="button" size="sm" variant="ghost" onClick={() => stop.current?.abort()}>Stop</Button>}
          <Button type="submit" size="sm" disabled={!status?.available || busy || !text.trim()}><Send className="h-3.5 w-3.5" /> Send</Button>
        </div>
      </form>
    </aside>
  );
}
