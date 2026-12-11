'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Activity, Building2, CircleDollarSign, Database, FolderOpen, Link2, OctagonAlert, Server, ShieldCheck, Sparkles } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, PageHeader, StatusBadge, cn } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi, usePermissions } from '@/lib/hooks';
import { MODULES } from '@/lib/modules';
import { useSession } from '@/lib/session';

interface Overview {
  counts: {
    companies: number; knowledgeItems: number; verifiedKnowledgeItems: number; mediaAssets: number; aiProviders: number;
    connectedAccounts: number; accountsNeedingReconnect: number; aiCostThisMonthUsd: number; aiTokensThisMonth: number;
  };
  autopilot: { orgStopped: boolean; globalStopped: boolean };
}

interface Status {
  database: { ok: boolean; message: string };
  redis: { ok: boolean; message: string };
  worker: { ok: boolean; lastHeartbeatMsAgo: number | null };
  mediaService: { ok: boolean; message: string; details: any };
  queues: Record<string, Record<string, number> | null>;
}

function Stat({ icon: Icon, label, value, hint, href }: { icon: any; label: string; value: string | number; hint?: string; href?: string }) {
  const body = (
    <Card className="p-5 transition hover:border-brand-300/60 dark:hover:border-brand-500/40">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{label}</p>
        <Icon className="h-4 w-4 text-brand-500" />
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>}
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function Health({ label, ok, detail }: { label: string; ok: boolean; detail: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="flex items-center gap-2.5">
        <span className={cn('h-2 w-2 rounded-full', ok ? 'bg-emerald-500 shadow-[0_0_0_3px] shadow-emerald-500/20' : 'bg-red-500 shadow-[0_0_0_3px] shadow-red-500/20')} />
        <span className="text-sm">{label}</span>
      </div>
      <span className="truncate text-xs text-zinc-500 dark:text-zinc-400">{detail}</span>
    </div>
  );
}

export default function CommandCenter() {
  const { orgId, me, reloadMe } = useSession();
  const perms = usePermissions();
  const overview = useApi<Overview>(orgId ? `/orgs/${orgId}/overview` : null);
  const status = useApi<Status>('/system/status');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const toggleStop = async (stopped: boolean) => {
    if (!orgId) return;
    if (stopped && !confirm('Stop all automatic actions for this organization now?')) return;
    setBusy(true);
    setErr(null);
    try {
      await api(`/orgs/${orgId}/autopilot`, { body: { stopped, reason: stopped ? 'Stopped from Command Center' : undefined } });
      await Promise.all([overview.reload(), reloadMe()]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const c = overview.data?.counts;
  const s = status.data;
  const live = MODULES.filter((m) => m.status === 'live').length;
  const partial = MODULES.filter((m) => m.status === 'partial').length;

  return (
    <div>
      <PageHeader
        title={`Hello${me ? `, ${me.user.name.split(' ')[0]}` : ''}`}
        description="Live status of your organization and the platform. Every number here comes from the database — nothing is simulated."
      />

      {overview.data?.autopilot.globalStopped && (
        <div className="mb-4">
          <Alert tone="red" title="Platform-wide emergency stop is active">All automatic actions are paused for every organization.</Alert>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={Building2} label="Companies" value={c?.companies ?? '—'} href="/companies" />
        <Stat icon={ShieldCheck} label="Verified knowledge" value={c ? `${c.verifiedKnowledgeItems} / ${c.knowledgeItems}` : '—'} hint="Verified facts the AI may use" href="/companies" />
        <Stat icon={FolderOpen} label="Media assets" value={c?.mediaAssets ?? '—'} href="/media" />
        <Stat icon={Link2} label="Connected accounts" value={c?.connectedAccounts ?? '—'} hint={c?.accountsNeedingReconnect ? `${c.accountsNeedingReconnect} need reconnecting` : 'Integrations start in M2'} href="/accounts" />
        <Stat icon={Sparkles} label="AI providers" value={c?.aiProviders ?? '—'} href="/settings?tab=ai" />
        <Stat icon={CircleDollarSign} label="AI cost this month" value={c ? `$${c.aiCostThisMonthUsd.toFixed(4)}` : '—'} hint={c ? `${c.aiTokensThisMonth.toLocaleString()} tokens` : undefined} href="/settings?tab=usage" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader title="System health" description="Checked live on page load" action={<Button size="sm" variant="ghost" onClick={() => status.reload()}>Refresh</Button>} />
          <div className="divide-y divide-zinc-100 px-5 dark:divide-ink-800">
            {s ? (
              <>
                <Health label="API" ok detail="responding" />
                <Health label="PostgreSQL" ok={s.database.ok} detail={s.database.message} />
                <Health label="Redis / queues" ok={s.redis.ok} detail={s.redis.message} />
                <Health label="Background worker" ok={s.worker.ok} detail={s.worker.lastHeartbeatMsAgo === null ? 'no heartbeat' : `${Math.round(s.worker.lastHeartbeatMsAgo / 1000)}s ago`} />
                <Health label="Media service" ok={s.mediaService.ok} detail={s.mediaService.ok ? `${s.mediaService.details?.device?.toUpperCase()} · ffmpeg ready` : s.mediaService.message} />
              </>
            ) : (
              <p className="py-4 text-sm text-zinc-500">{status.error ?? 'Checking…'}</p>
            )}
          </div>
          <div className="flex items-center gap-2 border-t border-zinc-100 px-5 py-3 text-xs text-zinc-500 dark:border-ink-800">
            <Server className="h-3.5 w-3.5" />
            {s?.queues?.media ? `Media queue: ${s.queues.media.waiting ?? 0} waiting · ${s.queues.media.active ?? 0} active · ${s.queues.media.failed ?? 0} failed` : 'Queue counts unavailable'}
          </div>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader title="Emergency stop" description="Pauses every automatic action (publishing, replies, AI spending by agents)." />
          <div className="space-y-4 p-5">
            <div className="flex items-center gap-3">
              <div className={cn('flex h-10 w-10 items-center justify-center rounded-xl', overview.data?.autopilot.orgStopped ? 'bg-red-600 text-white' : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10')}>
                {overview.data?.autopilot.orgStopped ? <OctagonAlert className="h-5 w-5" /> : <Activity className="h-5 w-5" />}
              </div>
              <div>
                <p className="text-sm font-medium">{overview.data?.autopilot.orgStopped ? 'Stopped' : 'Running normally'}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Organization autopilot</p>
              </div>
            </div>
            {perms.has('autopilot.control') ? (
              overview.data?.autopilot.orgStopped ? (
                <Button variant="secondary" className="w-full" loading={busy} onClick={() => toggleStop(false)}>Resume automation</Button>
              ) : (
                <Button variant="danger" className="w-full" loading={busy} onClick={() => toggleStop(true)}>
                  <OctagonAlert className="h-4 w-4" /> Stop all automation
                </Button>
              )
            ) : (
              <p className="text-xs text-zinc-500">Your role cannot change the emergency stop.</p>
            )}
            {err && <p className="text-xs text-red-600">{err}</p>}
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Autonomous agents are not active yet (M13); the stop is already enforced by the background worker.</p>
          </div>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader title="Build status" description={`${live} live · ${partial} partly live · ${MODULES.length - live - partial} pending`} />
          <div className="max-h-80 divide-y divide-zinc-100 overflow-y-auto px-5 dark:divide-ink-800">
            {MODULES.map((m) => (
              <Link key={m.slug} href={m.href} className="flex items-center justify-between py-2 text-sm hover:text-brand-600">
                <span className="truncate">{m.name}</span>
                <span className="flex items-center gap-2">
                  {m.status !== 'live' && <Badge>{m.milestone}</Badge>}
                  <StatusBadge status={m.status} />
                </span>
              </Link>
            ))}
          </div>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader title="Natural-language command center" description="English, Urdu and Roman Urdu commands" />
        <div className="flex items-center gap-3 p-5 text-sm text-zinc-500 dark:text-zinc-400">
          <Database className="h-4 w-4" />
          Not built yet — planned for M13, after content, publishing and inbox exist for the commands to act on. Until then, use the AI Assistant.
        </div>
      </Card>
    </div>
  );
}
