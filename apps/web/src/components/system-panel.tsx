'use client';

import { useState } from 'react';
import { OctagonAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { Alert, ask, Button, Card, CardHeader, Skeleton, cn, toastError } from './ui';

interface Status {
  database: { ok: boolean; message: string };
  redis: { ok: boolean; message: string };
  worker: { ok: boolean; lastHeartbeatMsAgo: number | null };
  mediaService: { ok: boolean; message: string; details: any };
  queues: Record<string, Record<string, number> | null>;
}

export function SystemPanel() {
  const { orgId, org, me, reloadMe, can } = useSession();
  const status = useApi<Status>('/system/status');
  const platform = useApi<{ autopilot: { globalStopped: boolean } }>(me?.user.isPlatformAdmin ? '/platform/settings' : null);
  const [busy, setBusy] = useState(false);
  const stop = async (path: string, stopped: boolean, title: string) => {
    if (stopped && (await ask({ title, confirm: 'Stop now', danger: true, body: <p>Campaigns, AI jobs and automatic actions pause until you turn them on again. Nothing is lost.</p> })) === null) return;
    setBusy(true);
    try { await api(path, { body: { stopped, reason: stopped ? 'Stopped from Settings' : undefined } }); await Promise.all([reloadMe(), platform.reload()]); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const s = status.data;
  const rows: [string, boolean, string][] = s ? [
    ['Database', s.database.ok, s.database.message], ['Job queue', s.redis.ok, s.redis.message],
    ['Background worker', s.worker.ok, s.worker.lastHeartbeatMsAgo === null ? 'Not running. Campaigns and reminders wait until it starts.' : `Answered ${Math.round(s.worker.lastHeartbeatMsAgo / 1000)} seconds ago`],
    ['Video and audio service', s.mediaService.ok, s.mediaService.ok ? 'Ready' : 'Not running. Only checks for uploaded video and audio need it.'],
  ] : [];
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="System health" action={<Button size="sm" variant="secondary" loading={status.loading} onClick={() => status.reload()}>Check again</Button>} />
        <ul className="divide-y divide-zinc-100 px-5 pb-3 text-sm dark:divide-ink-800">
          {!s && <li className="py-3">{status.error ?? <Skeleton className="h-24" />}</li>}
          {rows.map(([name, ok, text]) => <li key={name} className="flex items-baseline gap-3 py-3"><span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', ok ? 'bg-emerald-500' : 'bg-red-500')} /><span className="w-44 shrink-0 font-medium">{name}<span className="sr-only">{ok ? ' works' : ' has a problem'}</span></span><span className="text-zinc-600 dark:text-zinc-400">{text}</span></li>)}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Emergency stop" description="Pauses campaigns, AI jobs and every automatic action." />
        <div className="space-y-4 px-5 pb-5">
          {org?.autopilotStopped ? <Alert tone="red" title={`${org.name} is stopped`} action={can('autopilot.control') && <Button size="sm" variant="secondary" loading={busy} onClick={() => stop(`/orgs/${orgId}/autopilot`, false, '')}>Turn on again</Button>} />
            : can('autopilot.control') ? <Button variant="danger" loading={busy} onClick={() => stop(`/orgs/${orgId}/autopilot`, true, `Stop everything for ${org?.name}?`)}><OctagonAlert className="h-4 w-4" /> Stop {org?.name}</Button> : <p className="text-sm text-zinc-500">Your role cannot change this.</p>}
          {me?.user.isPlatformAdmin && platform.data && (
            <div className="border-t border-zinc-100 pt-4 dark:border-ink-800">
              {platform.data.autopilot.globalStopped ? <Alert tone="red" title="All organizations on this server are stopped" action={<Button size="sm" variant="secondary" loading={busy} onClick={() => stop('/platform/autopilot', false, '')}>Turn on again</Button>} />
                : <Button variant="secondary" loading={busy} onClick={() => stop('/platform/autopilot', true, 'Stop every organization on this server?')}>Stop every organization on this server</Button>}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
