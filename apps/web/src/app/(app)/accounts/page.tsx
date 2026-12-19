'use client';

import { useCallback, useEffect, useState } from 'react';
import { Link2, Plus, RefreshCw, Unplug } from 'lucide-react';
import { Alert, Badge, Button, Card, Empty, ErrorText, IconButton, Modal, PageHeader, ask, toast, toastError } from '@/components/ui';
import { PlatformTag } from '@/components/post-bits';
import { SocialSetup, type AppSetup } from '@/components/social-setup';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface Account { id: string; displayName: string | null; externalId: string; status: 'connected' | 'needs_reconnect' | 'disconnected'; statusMessage: string | null }
interface Provider {
  id: string; name: string; app: string; login: string; platformAppConfigured: boolean; setup: AppSetup; returnAddresses: string[]; blocked: string | null; accounts: Account[];
}
interface Found { key: string; provider: string; name: string }

const NOTES: Record<string, string> = {
  facebook: 'Connects your Pages and the Instagram accounts linked to them.',
  instagram: 'Uses your Facebook login. The account must be a business or creator account linked to a Page.',
  youtube: 'Connects your channel.',
  linkedin: 'Connects your personal profile. LinkedIn must approve the app before company Pages can connect.',
  x: 'Connects your profile. X charges for API use.',
  tiktok: 'Connects your TikTok account.',
  threads: 'Connects your Threads profile.',
  pinterest: 'Connects your Pinterest account.',
  google_business: 'Connects your business places. Google must approve access first.',
};
const WHY: Record<string, string> = {
  cancelled: 'The login was cancelled. Nothing was connected.',
  app: 'The platform did not accept the app. Check the app ID, the secret and the return address, then try again.',
  empty: 'The login worked, but no account was found. Check that you allowed access to the right Page or channel, and that you manage it.',
  approval: 'The platform has not approved this access yet, or its limit is reached.',
  unavailable: 'The platform did not answer. Try again in a few minutes.',
};

export default function AccountsPage() {
  const { orgId, companyId, companies, me, can, setCompanyId } = useSession();
  const company = companies.find((c) => c.id === companyId);
  const data = useApi<{ providers: Provider[] }>(orgId && companyId ? `/orgs/${orgId}/workspaces/${companyId}/social` : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [setup, setSetup] = useState<Provider | null>(null);
  const [failed, setFailed] = useState<{ platform: string; why: string } | null>(null);
  const [pick, setPick] = useState<{ id: string; ws: string } | null>(null);
  const providers = data.data?.providers ?? [];
  const nameOf = (id: string) => providers.find((p) => p.id === id)?.name ?? 'The platform';
  const mayConnect = can('social.manage');

  // The platform sends the person back here with the result in the address.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const result = q.get('connect') ?? (q.get('youtube') === 'connected' ? 'done' : q.get('youtube'));
    if (!result || !companies.length) return;
    const ws = q.get('company');
    if (ws && companies.some((c) => c.id === ws)) setCompanyId(ws);
    history.replaceState(null, '', '/accounts');
    if (result === 'done') toast('Account connected');
    if (result === 'failed') setFailed({ platform: q.get('platform') ?? 'youtube', why: WHY[q.get('why') ?? ''] ?? WHY.app });
    if (result === 'choose' && ws && q.get('pick')) setPick({ id: q.get('pick')!, ws });
  }, [companies, setCompanyId]);

  const login = useCallback(async (p: Provider) => {
    setBusy(p.id); setFailed(null);
    try {
      const { url } = await api<{ url: string }>(`/orgs/${orgId}/workspaces/${companyId}/social/${p.login}/connect`, { body: {} });
      location.assign(url);
    } catch (e) { toastError(e); setBusy(null); }
  }, [orgId, companyId]);
  const connect = (p: Provider) => {
    if (p.platformAppConfigured) return void login(p);
    if (me?.user.isPlatformAdmin) return setSetup(p);
    toast(`Ask the owner of this Orbit to set up ${p.name} first.`, 'error');
  };
  const disconnect = async (a: Account) => {
    if ((await ask({ title: `Disconnect ${a.displayName ?? 'this account'}?`, confirm: 'Disconnect', danger: true, body: <p>Orbit erases its access. You can connect it again later.</p> })) === null) return;
    try { await api(`/orgs/${orgId}/workspaces/${companyId}/social/accounts/${a.id}/disconnect`, { body: {} }); await data.reload(); } catch (e) { toastError(e); }
  };

  if (!companyId) return <Empty title="Choose or add a company first" />;
  return (
    <div>
      <PageHeader title="Social Accounts" description={`Connect the accounts of ${company?.name ?? 'this company'}. You log in on the platform's own page, so Orbit never sees your password.`} />
      {failed && <div className="mb-6"><Alert tone="red" title={`${nameOf(failed.platform)} is not connected`}>{failed.why}</Alert></div>}
      {data.error && <Alert tone="red" title="Could not load accounts">{data.error}</Alert>}
      {!data.data && !data.error && <div className="h-96 animate-pulse rounded-xl bg-zinc-200/60 dark:bg-ink-850" />}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {providers.map((p) => {
          const live = p.accounts.filter((a) => a.status !== 'disconnected');
          return (
            <Card key={p.id} className="flex flex-col p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="min-w-0 truncate font-semibold">{p.name}</h2>
                {live.some((a) => a.status === 'needs_reconnect') ? <Badge tone="amber">Log in again</Badge> : live.length > 0 && <Badge tone="green">Connected</Badge>}
              </div>
              <p className="mt-2 text-[13px] text-zinc-600 dark:text-zinc-400">{NOTES[p.id]}</p>
              {live.length > 0 && (
                <ul className="mt-3 divide-y divide-zinc-100 dark:divide-ink-800">
                  {live.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <span className="min-w-0"><span className="block truncate font-medium">{a.displayName ?? a.externalId}</span>{a.status === 'needs_reconnect' && <span className="block text-xs text-amber-800 dark:text-amber-200">{a.statusMessage}</span>}</span>
                      {mayConnect && <IconButton label={`Disconnect ${a.displayName ?? p.name}`} onClick={() => void disconnect(a)}><Unplug /></IconButton>}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-auto pt-4">
                {p.blocked ? <p className="text-[13px] text-zinc-600 dark:text-zinc-400">{p.blocked}</p> : mayConnect && (
                  <Button className="w-full" variant={live.length ? 'secondary' : undefined} loading={busy === p.id} disabled={!!busy} onClick={() => connect(p)}>
                    {live.some((a) => a.status === 'needs_reconnect') ? <><RefreshCw className="h-4 w-4" /> Log in again</> : live.length ? <><Plus className="h-4 w-4" /> Connect another</> : <><Link2 className="h-4 w-4" /> Connect {p.name}</>}
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      <p className="mt-6 text-[13px] text-zinc-600 dark:text-zinc-400">Connecting lets Orbit read the account name only. Orbit does not post by itself yet.</p>
      {setup && <SocialSetup app={setup.app} name={setup.name} setup={setup.setup} addresses={setup.returnAddresses} saveLabel="Save and connect" onClose={() => setSetup(null)} onSaved={() => login(setup)} />}
      {pick && orgId && <PickAccounts orgId={orgId} ws={pick.ws} id={pick.id} company={companies.find((c) => c.id === pick.ws)?.name ?? 'this company'} onClose={() => setPick(null)} onSaved={() => { setPick(null); void data.reload(); }} />}
    </div>
  );
}

function PickAccounts({ orgId, ws, id, company, onClose, onSaved }: { orgId: string; ws: string; id: string; company: string; onClose: () => void; onSaved: () => void }) {
  const path = `/orgs/${orgId}/workspaces/${ws}/social/pick/${id}`;
  const list = useApi<{ accounts: Found[] }>(path);
  const [keys, setKeys] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { const r = await api<{ connected: number }>(path, { body: { keys } }); toast(r.connected === 1 ? 'Account connected' : `${r.connected} accounts connected`); onSaved(); }
    catch (e) { toastError(e); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Which accounts belong to ${company}?`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy} disabled={!keys.length}>Connect {keys.length || ''}</Button></>}>
      <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">Choose only this company&apos;s accounts. Connect the other companies from their own workspace.</p>
      <ErrorText error={list.error} />
      <ul className="divide-y divide-zinc-100 dark:divide-ink-800">
        {list.data?.accounts.map((a) => (
          <li key={a.key}>
            <label className="flex cursor-pointer items-center gap-3 py-2.5 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={keys.includes(a.key)} onChange={(e) => setKeys((k) => (e.target.checked ? [...k, a.key] : k.filter((x) => x !== a.key)))} />
              <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span><PlatformTag id={a.provider} />
            </label>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
