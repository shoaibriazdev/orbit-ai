'use client';

import { useState } from 'react';
import { Alert, Badge, Button, Card, PageHeader, ask, toast, toastError } from '@/components/ui';
import { SocialSetup, type AppSetup } from '@/components/social-setup';
import { api, timeAgo } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface App { provider: string; name: string; setup: AppSetup; configured: boolean; clientIdMasked: string | null; redirectUris: string[]; updatedAt: string | null }

export default function IntegrationsPage() {
  const { me } = useSession();
  const data = useApi<{ oauthApps: App[] }>(me?.user.isPlatformAdmin ? '/platform/settings' : null);
  const [open, setOpen] = useState<App | null>(null);
  if (me && !me.user.isPlatformAdmin) return <Alert title="Owner only">Ask the owner of this Orbit to set up the platforms.</Alert>;
  const clear = async (a: App) => {
    if ((await ask({ title: `Remove the ${a.name} app?`, confirm: 'Remove', danger: true, body: <p>Connected accounts stop working when their login runs out, until you add the app again.</p> })) === null) return;
    try { await api(`/platform/oauth-apps/${a.provider}/clear`, { body: {} }); await data.reload(); } catch (e) { toastError(e); }
  };
  return (
    <div>
      <PageHeader title="Integrations" description="Each platform needs one developer app for this Orbit. Set it up once, then connect accounts under Social Accounts." />
      {data.error && <Alert tone="red">{data.error}</Alert>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.data?.oauthApps.map((a) => (
          <Card key={a.provider} className="flex flex-col p-5">
            <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{a.name}</h2>{a.configured ? <Badge tone="green">Set up</Badge> : <Badge>Not set up</Badge>}</div>
            {a.configured && <p className="mt-2 text-[13px] text-zinc-600 dark:text-zinc-400">{a.setup.idLabel} {a.clientIdMasked}, saved {timeAgo(a.updatedAt)}</p>}
            <div className="mt-auto flex gap-2 pt-4">
              <Button size="sm" variant="secondary" onClick={() => setOpen(a)}>{a.configured ? 'Replace' : 'Set up'}</Button>
              {a.configured && <Button size="sm" variant="ghost" onClick={() => void clear(a)}>Remove</Button>}
            </div>
          </Card>
        ))}
      </div>
      {open && <SocialSetup app={open.provider} name={open.name} setup={open.setup} addresses={open.redirectUris} saveLabel="Save" onClose={() => setOpen(null)} onSaved={async () => { setOpen(null); toast('Saved'); await data.reload(); }} />}
    </div>
  );
}
