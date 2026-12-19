'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, CheckCircle2, PenLine, SlidersHorizontal } from 'lucide-react';
import { DayBars, NamedBars } from '@/components/charts';
import { CompanyMark } from '@/components/company-mark';
import { PostThumb, type Post } from '@/components/post-bits';
import { Alert, Badge, Button, Card, CardHeader, IconButton, Input, Modal, PageHeader, Segmented, Select, Skeleton, Switch } from '@/components/ui';
import { actionText, money, num, platformName, STATUS_LABEL, STATUS_TONE, when } from '@/lib/format';
import { timeAgo } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useScope } from '@/lib/scope';
import { stored, store, useSession } from '@/lib/session';

interface Dash {
  status: Record<string, number>;
  totals: Record<'created' | 'ai_posts' | 'published' | 'ai_images' | 'designs' | 'campaigns' | 'accounts' | 'reconnect' | 'failed_campaigns' | 'failed_jobs' | 'due_now', number>;
  ai: { calls: number; failures: number; tokens: number; images: number; cost: number };
  daily: { day: string; created: number; published: number; tokens: number }[];
  platforms: { platform: string; n: number }[];
  companies: { id: string; name: string; scheduled: number; pending: number; published: number; drafts: number }[];
  upcoming: Post[];
  activity: { id: number; action: string; data: any; created_at: string; actor: string | null }[];
  audience: { reason: string };
  freeMode: boolean;
}

const RANGES = [{ id: 'today', label: 'Today' }, { id: '7', label: 'Last 7 days' }, { id: '30', label: 'Last 30 days' }, { id: '90', label: 'Last 90 days' }, { id: 'custom', label: 'Choose dates' }];
const WIDGETS = { chart: 'Posts per day', upcoming: 'Coming up', companies: 'Companies', ai: 'AI use', platforms: 'Posts by platform', audience: 'Audience', activity: 'Recent activity' };
type Widget = keyof typeof WIDGETS;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function OverviewPage() {
  const { orgId, me, company, companies, companyId, setCompanyId, can } = useSession();
  const { scope, setScope, query } = useScope();
  const [range, setRange] = useState('30');
  const [dates, setDates] = useState(() => ({ from: iso(new Date(Date.now() - 13 * 864e5)), to: iso(new Date()) }));
  const [layout, setLayout] = useState<{ order: Widget[]; hidden: Widget[] }>({ order: Object.keys(WIDGETS) as Widget[], hidden: [] });
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    try {
      const s = JSON.parse(stored('orbit.widgets') ?? 'null');
      if (s) { const known = Object.keys(WIDGETS) as Widget[]; setLayout({ order: [...s.order.filter((w: Widget) => known.includes(w)), ...known.filter((w) => !s.order.includes(w))], hidden: s.hidden }); }
    } catch { /* keep the default layout */ }
  }, []);
  const save = (l: typeof layout) => { setLayout(l); store('orbit.widgets', JSON.stringify(l)); };

  const period = useMemo(() => {
    const start = range === 'custom' ? new Date(`${dates.from}T00:00:00`) : new Date(`${iso(new Date())}T00:00:00`);
    if (range !== 'custom' && range !== 'today') start.setDate(start.getDate() - Number(range) + 1);
    const end = new Date(`${range === 'custom' ? dates.to : iso(new Date())}T00:00:00`);
    end.setDate(end.getDate() + 1);
    return +end > +start ? `from=${encodeURIComponent(start.toISOString())}&to=${encodeURIComponent(end.toISOString())}` : null;
  }, [range, dates]);
  const ready = orgId && period && can('content.read') && (scope === 'all' || companyId || companies.length === 0);
  const { data: d, error } = useApi<Dash>(ready ? `/orgs/${orgId}/dashboard?${period}&${query}` : null);

  const todo: { text: ReactNode; href: string; tone: 'amber' | 'red' | 'brand' }[] = [];
  if (d) {
    const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    if (d.totals.due_now) todo.push({ text: `${s(d.totals.due_now, 'post')} to publish now`, href: '/queue', tone: 'brand' });
    if (d.status.pending_approval) todo.push({ text: `${s(d.status.pending_approval, 'post')} waiting for approval`, href: '/approvals', tone: 'amber' });
    if (d.status.generated) todo.push({ text: `${s(d.status.generated, 'AI draft')} to review`, href: '/content?status=generated', tone: 'brand' });
    if (d.totals.failed_campaigns) todo.push({ text: `${s(d.totals.failed_campaigns, 'campaign')} stopped`, href: '/content', tone: 'red' });
    if (d.totals.reconnect) todo.push({ text: `${s(d.totals.reconnect, 'account')} to reconnect`, href: '/accounts', tone: 'red' });
  }

  const widgets: Record<Widget, { wide?: boolean; body: ReactNode }> | null = d && {
    chart: { wide: true, body: <><CardHeader title="Posts per day" /><div className="px-5 pb-5"><DayBars rows={d.daily} series={[{ key: 'created', label: 'Created' }, { key: 'published', label: 'Published' }]} empty="No posts were created or published in this period." /></div></> },
    upcoming: {
      body: (
        <><CardHeader title="Coming up" action={<Link href="/calendar" className="text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-300">Calendar</Link>} />
          <div className="px-2 pb-2">
            {d.upcoming.length === 0 && <p className="px-3 pb-4 text-sm text-zinc-500 dark:text-zinc-400">Nothing is planned yet.</p>}
            {d.upcoming.slice(0, 5).map((p) => (
              <Link key={p.id} href={`/content?post=${p.id}`} className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-zinc-50 dark:hover:bg-ink-850">
                <PostThumb post={p} className="h-11 w-9 rounded" />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{p.title}</span><span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{when(p.scheduledAt, companies.find((c) => c.id === p.workspaceId)?.timezone)}, {platformName(p.platform)}</span></span>
                <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
              </Link>
            ))}
          </div></>
      ),
    },
    companies: {
      wide: true,
      body: (
        <><CardHeader title="Companies" />
          <div className="scroll-thin overflow-x-auto px-5 pb-4"><table className="w-full min-w-[30rem] text-sm">
            <thead><tr className="text-left text-xs text-zinc-500 dark:text-zinc-400">{['Company', 'Drafts', 'To approve', 'Scheduled', 'Published'].map((h, i) => <th key={h} className={`pb-2 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
            <tbody className="tabular-nums">{d.companies.map((c) => (
              <tr key={c.id} className="border-t border-zinc-100 dark:border-ink-800">
                <td className="py-2"><button type="button" onClick={() => { setCompanyId(c.id); setScope('one'); }} className="flex items-center gap-2.5 font-medium hover:text-brand-700 dark:hover:text-brand-300"><CompanyMark company={companies.find((x) => x.id === c.id) ?? c} />{c.name}</button></td>
                <td className="text-right">{c.drafts}</td><td className="text-right">{c.pending}</td><td className="text-right">{c.scheduled}</td><td className="text-right">{c.published}</td>
              </tr>))}</tbody>
          </table></div></>
      ),
    },
    ai: {
      body: (
        <><CardHeader title="AI use" action={<Badge tone={d.freeMode ? 'green' : 'neutral'}>{d.freeMode ? 'Free mode on' : 'Paid allowed'}</Badge>} />
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 pb-5 text-sm">
            {[['Requests', num(d.ai.calls)], ['Failed', num(d.ai.failures)], ['Tokens', num(d.ai.tokens)], ['Cost', money(d.ai.cost)]].map(([k, v]) => <div key={k}><dt className="text-xs text-zinc-500 dark:text-zinc-400">{k}</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums">{v}</dd></div>)}
          </dl></>
      ),
    },
    platforms: { body: <><CardHeader title="Posts by platform" /><div className="px-5 pb-5">{d.platforms.length ? <NamedBars rows={d.platforms.map((p) => ({ id: p.platform, label: platformName(p.platform), value: p.n }))} /> : <p className="text-sm text-zinc-500 dark:text-zinc-400">No posts were created in this period.</p>}</div></> },
    audience: {
      body: <><CardHeader title="Audience" /><div className="px-5 pb-5 text-sm text-zinc-600 dark:text-zinc-400"><p>{d.audience.reason}</p><Link href="/accounts" className="mt-3 inline-flex items-center gap-1 font-medium text-brand-700 hover:underline dark:text-brand-300">Social accounts <ArrowRight className="h-3.5 w-3.5" /></Link></div></>,
    },
    activity: {
      body: (
        <><CardHeader title="Recent activity" action={can('audit.read') && <Link href="/activity" className="text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-300">All activity</Link>} />
          <ul className="space-y-2.5 px-5 pb-5 text-sm">
            {d.activity.length === 0 && <li className="text-zinc-500 dark:text-zinc-400">Nothing to show for your role.</li>}
            {d.activity.slice(0, 7).map((a) => <li key={a.id} className="flex justify-between gap-3"><span className="min-w-0 truncate"><span className="font-medium">{a.actor ?? 'Orbit'}</span> {actionText(a.action)}{a.data?.title ? `: ${a.data.title}` : ''}</span><span className="shrink-0 text-xs text-zinc-500">{timeAgo(a.created_at)}</span></li>)}
          </ul></>
      ),
    },
  };

  return (
    <div>
      <PageHeader
        title={scope === 'one' && company ? company.name : 'All companies'}
        description={me ? `Signed in as ${me.user.name}. Every number is counted from your own data.` : undefined}
        actions={
          <>
            {companies.length > 1 && <Segmented label="Show" value={scope} onChange={setScope} options={[{ id: 'one', label: 'This company' }, { id: 'all', label: 'All' }]} />}
            <Select aria-label="Period" className="h-9 w-40" value={range} onChange={(e) => setRange(e.target.value)}>{RANGES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select>
            <IconButton label="Choose what to show" className="h-9 w-9 border border-zinc-200 bg-white dark:border-ink-700 dark:bg-ink-900" onClick={() => setEditing(true)}><SlidersHorizontal /></IconButton>
            {can('content.write') && companies.length > 0 && <Link href="/generate"><Button variant="ai" className="h-9"><PenLine className="h-4 w-4" /> Create with AI</Button></Link>}
          </>
        }
      />
      {range === 'custom' && (
        <div className="mb-5 flex flex-wrap items-center gap-2 text-sm"><Input aria-label="From" type="date" className="h-9 w-40" value={dates.from} onChange={(e) => e.target.value && setDates({ ...dates, from: e.target.value })} /> to <Input aria-label="To" type="date" className="h-9 w-40" value={dates.to} onChange={(e) => e.target.value && setDates({ ...dates, to: e.target.value })} />{!period && <span className="text-red-700 dark:text-red-300">The end date is before the start date.</span>}</div>
      )}
      {error && <Alert tone="red" title="The overview could not be loaded">{error}</Alert>}
      {companies.length === 0 && d && <Alert title="Add your first company" action={can('workspace.create') && <Link href="/companies"><Button size="sm">Add a company</Button></Link>}>Each company gets its own brand, facts, media and calendar.</Alert>}

      {!d && !error ? (
        <div className="space-y-5"><Skeleton className="h-24" /><div className="grid gap-5 xl:grid-cols-3"><Skeleton className="h-72 xl:col-span-2" /><Skeleton className="h-72" /></div></div>
      ) : d && widgets && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2" aria-label="Needs your attention">
            {todo.length === 0 && companies.length > 0 && <span className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> Nothing is waiting for you.</span>}
            {todo.map((t) => (
              <Link key={t.href + t.tone} href={t.href} className={`group flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition ${{ amber: 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100', red: 'border-red-300 bg-red-50 text-red-900 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-100', brand: 'border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-500/40 dark:bg-brand-500/15 dark:text-brand-100' }[t.tone]}`}>
                {t.text}<ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </Link>
            ))}
          </div>
          <Card>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-zinc-200 md:grid-cols-3 xl:grid-cols-6 dark:bg-ink-700/80">
              {([['Published', d.totals.published, 'in this period'], ['Scheduled', d.status.scheduled ?? 0, 'right now'], ['Posts created', d.totals.created, `${d.totals.ai_posts} with AI`], ['Carousels', d.totals.designs, 'in this period'], ['AI pictures', d.totals.ai_images, 'in this period'], ['Connected accounts', d.totals.accounts, d.totals.accounts ? 'right now' : 'none yet']] as const).map(([k, v, h]) => (
                <div key={k} className="bg-white px-5 py-4 dark:bg-ink-900"><dt className="text-[13px] text-zinc-600 dark:text-zinc-400">{k}</dt><dd className="mt-1 text-[28px] font-semibold leading-none tabular-nums tracking-tight">{num(v)}</dd><p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">{h}</p></div>
              ))}
            </dl>
          </Card>
          <div className="grid grid-flow-dense gap-5 xl:grid-cols-3">
            {layout.order.filter((w) => !layout.hidden.includes(w) && (w !== 'companies' || (scope === 'all' && d.companies.length > 1))).map((w) => <Card key={w} className={widgets[w].wide ? 'min-w-0 xl:col-span-2' : 'min-w-0'}>{widgets[w].body}</Card>)}
          </div>
        </div>
      )}

      <Modal open={editing} onClose={() => setEditing(false)} title="What to show" size="sm" footer={<Button onClick={() => setEditing(false)}>Done</Button>}>
        <ul className="space-y-1">
          {layout.order.map((w, i) => {
            const move = (by: number) => { const o = [...layout.order]; [o[i], o[i + by]] = [o[i + by], o[i]]; save({ ...layout, order: o }); };
            return (
              <li key={w} className="flex items-center gap-2">
                <div className="flex-1"><Switch label={WIDGETS[w]} checked={!layout.hidden.includes(w)} onChange={(v) => save({ ...layout, hidden: v ? layout.hidden.filter((x) => x !== w) : [...layout.hidden, w] })} /></div>
                <IconButton label={`Move ${WIDGETS[w]} up`} disabled={i === 0} onClick={() => move(-1)}><ArrowUp /></IconButton>
                <IconButton label={`Move ${WIDGETS[w]} down`} disabled={i === layout.order.length - 1} onClick={() => move(1)}><ArrowDown /></IconButton>
              </li>
            );
          })}
        </ul>
      </Modal>
    </div>
  );
}
