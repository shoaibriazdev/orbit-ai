'use client';

import { useState } from 'react';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { Alert, Badge, Button, Card, ErrorText, Field, Input, PageHeader, ask } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface App { provider: string; name: string; where: string; configured: boolean; clientIdMasked: string | null; redirectUri: string; updatedAt: string | null }

function AppCard({ app, onSaved }: { app: App; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setError(null);
    try {
      await api(`/platform/oauth-apps/${app.provider}`, { method: 'PUT', body: { clientId, clientSecret } });
      setClientId(''); setClientSecret(''); setOpen(false); onSaved();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const clear = async () => {
    if ((await ask({ title: `Remove the ${app.name} credentials?`, confirm: 'Remove', danger: true, body: <p>Connected accounts of this platform stop working until you add them again.</p> })) === null) return;
    await api(`/platform/oauth-apps/${app.provider}/clear`, { body: {} });
    onSaved();
  };
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="font-semibold">{app.name}</p>
        {app.configured ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> Credentials saved</Badge> : <Badge><KeyRound className="h-3 w-3" /> Not configured</Badge>}
      </div>
      <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Create the app in: {app.where}</p>
      <p className="mt-1 break-all text-xs text-zinc-500 dark:text-zinc-400">Redirect URI: <code className="rounded bg-zinc-100 px-1 dark:bg-ink-800">{app.redirectUri}</code></p>
      {app.configured && <p className="mt-1 text-xs text-zinc-500">Client ID {app.clientIdMasked}, updated {timeAgo(app.updatedAt)}</p>}
      {open ? (
        <div className="mt-4 space-y-3">
          <Field label="Client ID"><Input value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" /></Field>
          <Field label="Client secret" hint="Encrypted before it is stored; it is never shown again."><Input type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} autoComplete="off" /></Field>
          <ErrorText error={error} />
          <div className="flex gap-2">
            <Button size="sm" onClick={save} loading={busy} disabled={!clientId || !clientSecret}>Save securely</Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>{app.configured ? 'Replace credentials' : 'Add credentials'}</Button>
          {app.configured && <Button size="sm" variant="ghost" onClick={clear}>Remove</Button>}
        </div>
      )}
    </Card>
  );
}

export default function IntegrationsPage() {
  const { me } = useSession();
  const data = useApi<{ oauthApps: App[] }>(me?.user.isPlatformAdmin ? '/platform/settings' : null);
  if (me && !me.user.isPlatformAdmin) return <Alert title="Platform administrators only">Ask the platform administrator to configure integrations.</Alert>;
  return (
    <div>
      <PageHeader title="Integrations" description="Each social platform needs one OAuth app for this installation. Companies then connect their own accounts through it." />
      <div className="mb-6">
        <Alert tone="amber" title="Saving credentials does not make a platform live">
          A platform becomes usable only after its connection flow is built and tested with a real account (YouTube first, in M2). Saving credentials now lets that test start immediately.
        </Alert>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.data?.oauthApps.map((a) => <AppCard key={a.provider} app={a} onSaved={() => void data.reload()} />)}
      </div>
      {data.error && <Alert tone="red">{data.error}</Alert>}
    </div>
  );
}
