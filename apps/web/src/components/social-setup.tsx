'use client';

import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { Button, ErrorText, Field, Input, Modal, toast } from '@/components/ui';
import { api } from '@/lib/api';

export interface AppSetup { url: string; idLabel: string; secretLabel: string; steps: string[] }

function Address({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1800); } catch { toast('Select the address and copy it by hand', 'error'); }
  };
  return (
    <div className="flex items-center gap-2 rounded-lg bg-zinc-100 py-1.5 pl-3 pr-1.5 dark:bg-ink-800">
      <code className="min-w-0 flex-1 break-all text-xs">{value}</code>
      <Button size="sm" variant="secondary" onClick={copy}>{done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{done ? 'Copied' : 'Copy'}</Button>
    </div>
  );
}

/** One-time setup of a platform's developer app. The ID and secret go straight to the server and are stored encrypted. */
export function SocialSetup({ app, name, setup, addresses, saveLabel, onClose, onSaved }: {
  app: string; name: string; setup: AppSetup; addresses: string[]; saveLabel: string; onClose: () => void; onSaved: () => Promise<void> | void;
}) {
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setError(null);
    try { await api(`/platform/oauth-apps/${app}`, { method: 'PUT', body: { clientId, clientSecret } }); await onSaved(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Set up ${name}`}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">You do this once. After that, every company connects with its normal login.</p>
        <ol className="list-decimal space-y-2 pl-5 text-sm marker:text-zinc-500">
          <li><a href={setup.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline dark:text-brand-300">Open the developer page <ExternalLink className="h-3.5 w-3.5" /></a></li>
          {setup.steps.map((s) => <li key={s}>{s}</li>)}
        </ol>
        <div className="space-y-1.5">
          <p className="text-[13px] font-medium">{addresses.length > 1 ? 'Return addresses' : 'Return address'}</p>
          {addresses.map((a) => <Address key={a} value={a} />)}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={setup.idLabel}><Input value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" /></Field>
          <Field label={setup.secretLabel} hint="Stored encrypted. It is never shown again."><Input type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} autoComplete="new-password" /></Field>
        </div>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={!clientId.trim() || !clientSecret.trim()}>{saveLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}
