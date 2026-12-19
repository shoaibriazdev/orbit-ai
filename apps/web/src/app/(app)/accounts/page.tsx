'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { CheckCircle2, CircleDashed, Info, KeyRound, Unplug } from 'lucide-react';
import { Alert, Badge, Button, Card, Empty, PageHeader, ask } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi, usePermissions } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface Provider {
  id: string; name: string; milestone: string; implemented: boolean; requirements: string[]; platformAppConfigured: boolean;
  accounts: { id: string; displayName: string | null; externalId: string; status: string; statusMessage: string | null }[];
}

export default function AccountsPage() {
  const { orgId, companyId, companies, me } = useSession();
  const perms = usePermissions();
  const company = companies.find((c) => c.id === companyId);
  const data = useApi<{ providers: Provider[] }>(orgId && companyId ? `/orgs/${orgId}/workspaces/${companyId}/social` : null);

  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('youtube') === 'failed')
      setError('YouTube authorization did not finish. Check consent, API access and the selected channel.');
  }, []);
  const connect = async () => {
    setBusy(true);
    setError('');
    try {
      const {url} = await api('/orgs/' + orgId + '/workspaces/' + companyId + '/social/youtube/connect',{body:{}});
      location.assign(url);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  const disconnect = async (accountId: string) => {
    if ((await ask({ title: 'Disconnect this account?', confirm: 'Disconnect', danger: true, body: <p>The stored access is erased here. You can also remove access in the platform&apos;s own settings.</p> })) === null) return;
    await api(`/orgs/${orgId}/workspaces/${companyId}/social/accounts/${accountId}/disconnect`, { body: {} });
    await data.reload();
  };

  if (!companyId) return <Empty title="Select or create a company first" />;

  return (
    <div>
      <PageHeader title="Connected Accounts" description={`Social accounts for ${company?.name ?? 'this company'}. Each company connects its own accounts through each platform's official login.`} />
      <div className="mb-6">
        <Alert tone="amber" title="YouTube: read-only trial">
          Live verification is pending. Connect a test channel to read its name and ID. Publishing and replies remain disabled.
          {me?.user.isPlatformAdmin && <> You can already store each platform&apos;s OAuth app credentials in <Link href="/integrations" className="font-medium underline">Integrations</Link>.</>}
        </Alert>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.data?.providers.map((p) => (
          <Card key={p.id} className="flex flex-col p-5">
            <div className="flex items-center justify-between">
              <p className="font-semibold">{p.name}</p>
              {p.id === "youtube" ? <Badge>Trial</Badge> : p.implemented ? <Badge tone="green">Available</Badge> : <Badge>Not ready yet</Badge>}
            </div>
            <div className="mt-3 flex items-center gap-2 text-xs">
              {p.platformAppConfigured ? (
                <span className="flex items-center gap-1 text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" /> Platform app credentials saved</span>
              ) : (
                <span className="flex items-center gap-1 text-zinc-500"><KeyRound className="h-3.5 w-3.5" /> Platform app not configured</span>
              )}
            </div>
            <ul className="mt-3 space-y-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              {p.requirements.map((r) => (
                <li key={r} className="flex gap-1.5"><Info className="mt-0.5 h-3 w-3 shrink-0" />{r}</li>
              ))}
            </ul>
            <div className="mt-4 space-y-2">
              {p.accounts.map((a) => (
                <div key={a.id} className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-ink-700">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{a.displayName ?? a.externalId}</p>
                    <p className="text-xs text-zinc-500">{a.status.replace('_', ' ')}{a.statusMessage ? `: ${a.statusMessage}` : ''}</p>
                  </div>
                  {perms.has('social.manage') && a.status !== 'disconnected' && (
                    <Button size="sm" variant="ghost" aria-label="Disconnect account" onClick={() => disconnect(a.id).catch(e => setError(e.message))}><Unplug className="h-3.5 w-3.5" /></Button>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-auto pt-4">
              {p.id === 'youtube' ? <>
                {error && <Alert tone="red" title="Connection failed">{error}</Alert>}
                {p.platformAppConfigured && perms.has('social.manage') &&
                  <Button disabled={busy} onClick={connect}>{busy ? 'Redirecting...' : 'Connect or reconnect YouTube'}</Button>}
              </> : (
                <p className="flex items-center gap-1.5 text-xs text-zinc-400"><CircleDashed className="h-3.5 w-3.5" /> Connect button appears when this integration is built and verified.</p>
              )}
            </div>
          </Card>
        ))}
      </div>
      {data.error && <Alert tone="red" title="Could not load accounts">{data.error}</Alert>}
    </div>
  );
}
