'use client';

import { useState } from 'react';
import { Check, Copy, KeyRound, Trash2 } from 'lucide-react';
import { Alert, Button, Card, CardHeader, ErrorText, Field, IconButton, Input, ask, toast, toastError } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';
import { useApi } from '@/lib/hooks';

interface Token { id: string; name: string; prefix: string; createdAt: string; lastUsedAt: string | null; expiresAt: string }

function CopyLine({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); } catch { toast('Select the text and copy it by hand', 'error'); }
  };
  return (
    <div className="flex items-center gap-2 rounded-lg bg-zinc-100 py-1.5 pl-3 pr-1.5 dark:bg-ink-800">
      <code className="min-w-0 flex-1 break-all text-xs">{text}</code>
      <Button size="sm" variant="secondary" onClick={copy} aria-label={label}>{done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{done ? 'Copied' : 'Copy'}</Button>
    </div>
  );
}

/** Personal access tokens for the Orbit plugin in Claude. */
export function ClaudeConnect() {
  const list = useApi<{ tokens: Token[] }>('/auth/tokens');
  const [name, setName] = useState('Claude on this PC');
  const [days, setDays] = useState(90);
  const [made, setMade] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const origin = typeof window === 'undefined' ? 'http://localhost:3000' : window.location.origin;

  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { const r = await api<{ token: string }>('/auth/tokens', { body: { name, days } }); setMade(r.token); await list.reload(); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  const revoke = async (t: Token) => {
    if ((await ask({ title: `Remove "${t.name}"?`, confirm: 'Remove', danger: true, body: <p>Claude can no longer use Orbit with this token.</p> })) === null) return;
    try { await api(`/auth/tokens/${t.id}/revoke`, { body: {} }); await list.reload(); } catch (err) { toastError(err); }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Connect Claude" description="Claude can then plan campaigns, write and edit posts, make carousels and pictures, and upload edited videos." />
        <div className="space-y-4 p-5 text-sm">
          <ol className="list-decimal space-y-3 pl-5 marker:text-zinc-500">
            <li>
              <p>Add the Orbit plugin in Claude Code. Type these two lines there:</p>
              <div className="mt-2 space-y-1.5">
                <CopyLine text="/plugin marketplace add shoaibriazdev/orbit-ai" label="Copy the first line" />
                <CopyLine text="/plugin install orbit@orbit-ai" label="Copy the second line" />
              </div>
            </li>
            <li>Make a token below. Orbit shows it only once.</li>
            <li>
              <p>Save it on this PC: paste the command Orbit shows into PowerShell, not into a chat. Then restart Claude.</p>
            </li>
          </ol>
          {made ? (
            <Alert tone="amber" title="Copy this command now. The token is not shown again.">
              <div className="mt-2 space-y-1.5">
                <CopyLine text={`setx ORBIT_TOKEN "${made}"; setx ORBIT_URL "${origin}"`} label="Copy the PowerShell command" />
              </div>
              <Button className="mt-3" size="sm" variant="secondary" onClick={() => setMade(null)}>I saved it</Button>
            </Alert>
          ) : (
            <form onSubmit={create} className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
              <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
              <Field label="Valid for (days)"><Input type="number" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value))} /></Field>
              <Button type="submit" loading={busy} disabled={!name.trim()}><KeyRound className="h-4 w-4" /> Make token</Button>
            </form>
          )}
          <ErrorText error={error} />
        </div>
      </Card>
      <Card>
        <CardHeader title="What Claude may do" description="It works as you, with these limits." />
        <div className="space-y-3 p-5 text-sm text-zinc-700 dark:text-zinc-300">
          <p><strong>Can:</strong> read companies and posts, write and edit drafts, send them for approval, start campaigns, make carousels and pictures, and upload files.</p>
          <p><strong>Cannot:</strong> approve, schedule, verify or publish posts, sign in, change passwords, AI keys, team members or social account connections.</p>
          <p className="text-zinc-600 dark:text-zinc-400">Changing your password removes every token.</p>
          <h3 className="pt-2 font-medium text-zinc-900 dark:text-zinc-100">Your tokens</h3>
          {list.data?.tokens.length ? (
            <ul className="divide-y divide-zinc-100 dark:divide-ink-800">
              {list.data.tokens.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0"><span className="block truncate font-medium">{t.name}</span><span className="block text-xs text-zinc-500">{t.prefix}… · {t.lastUsedAt ? `used ${timeAgo(t.lastUsedAt)}` : 'not used yet'} · ends {new Date(t.expiresAt).toLocaleDateString()}</span></span>
                  <IconButton label={`Remove ${t.name}`} onClick={() => void revoke(t)}><Trash2 /></IconButton>
                </li>
              ))}
            </ul>
          ) : <p className="text-zinc-600 dark:text-zinc-400">None yet.</p>}
        </div>
      </Card>
    </div>
  );
}
