'use client';

import { useState } from 'react';
import { ShieldCheck, ShieldX } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, PageHeader, Tabs } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface Entry { id: string; actor_type: string; actor_name: string | null; action: string; target_type: string | null; data: Record<string, unknown>; ip: string | null; created_at: string }
interface Job { id: string; queue: string; job_type: string; target_type: string | null; target_id: string | null; status: string; error: string | null; created_at: string; finished_at: string | null }

export default function ActivityPage() {
  const { orgId } = useSession();
  const [tab, setTab] = useState<'audit' | 'jobs'>('audit');
  const audit = useApi<{ entries: Entry[] }>(orgId ? `/orgs/${orgId}/audit?limit=100` : null);
  const jobs = useApi<{ jobs: Job[] }>(orgId && tab === 'jobs' ? `/orgs/${orgId}/jobs` : null);
  const [check, setCheck] = useState<{ ok: boolean; checked: number; brokenAtId: string | null; reason: string | null } | null>(null);
  const [busy, setBusy] = useState(false);

  const verify = async () => {
    setBusy(true);
    try { setCheck(await api(`/orgs/${orgId}/audit/verify`)); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="Activity Log" description="Every important action, recorded in a hash-chained log that the application itself cannot edit." actions={<Button variant="secondary" onClick={verify} loading={busy}><ShieldCheck className="h-4 w-4" /> Verify integrity</Button>} />
      {check && (
        <div className="mb-4">
          {check.ok ? (
            <Alert tone="green" title={`The log is complete: ${check.checked} entries checked, none changed`} />
          ) : (
            <Alert tone="red" title="Tampering detected"><span className="flex items-center gap-1"><ShieldX className="h-4 w-4" /> Entry #{check.brokenAtId}: {check.reason}</span></Alert>
          )}
        </div>
      )}
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'audit', label: 'Audit log' }, { id: 'jobs', label: 'Background jobs' }]} />
      {tab === 'audit' ? (
        <Card>
          <CardHeader title="Recent activity" description="Newest first" />
          <div className="divide-y divide-zinc-100 dark:divide-ink-800">
            {audit.data?.entries.map((e) => (
              <div key={e.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <Badge tone={e.actor_type === 'system' ? 'blue' : e.actor_type === 'agent' ? 'brand' : 'neutral'}>{e.actor_type}</Badge>
                <span className="font-medium">{e.action}</span>
                <span className="text-zinc-500">{e.actor_name ?? ''}</span>
                {Object.keys(e.data ?? {}).length > 0 && <code className="max-w-md truncate rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] dark:bg-ink-800">{JSON.stringify(e.data)}</code>}
                <span className="ml-auto text-xs text-zinc-500">#{e.id}, {timeAgo(e.created_at)}</span>
              </div>
            ))}
            {audit.data?.entries.length === 0 && <p className="px-5 py-6 text-sm text-zinc-500">No activity yet.</p>}
          </div>
        </Card>
      ) : (
        <Card>
          <CardHeader title="Background jobs" description="Queued work handled by the Node worker and the Python media service" />
          <div className="divide-y divide-zinc-100 dark:divide-ink-800">
            {jobs.data?.jobs.map((j) => (
              <div key={j.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <Badge tone={j.status === 'done' ? 'green' : j.status === 'failed' ? 'red' : j.status === 'running' ? 'blue' : 'amber'}>{j.status}</Badge>
                <span className="font-medium">{j.queue}/{j.job_type}</span>
                <span className="text-xs text-zinc-500">{j.target_type} {j.target_id?.slice(0, 8)}</span>
                {j.error && <span className="text-xs text-red-600">{j.error}</span>}
                <span className="ml-auto text-xs text-zinc-500">{timeAgo(j.created_at)}</span>
              </div>
            ))}
            {jobs.data?.jobs.length === 0 && <p className="px-5 py-6 text-sm text-zinc-500">No jobs yet.</p>}
          </div>
        </Card>
      )}
    </div>
  );
}
