'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { POST_STATUSES } from '@aisos/core/content';
import { DayBars, NamedBars } from '@/components/charts';
import { Alert, Button, Card, CardHeader, Empty, PageHeader, Segmented, Select, Skeleton } from '@/components/ui';
import { money, num, platformName, STATUS_LABEL } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useScope } from '@/lib/scope';
import { useSession } from '@/lib/session';

interface Dash { status: Record<string, number>; totals: Record<string, number>; ai: { calls: number; failures: number; tokens: number; images: number; cost: number }; daily: { day: string; created: number; published: number; tokens: number }[]; platforms: { platform: string; n: number }[]; companies: { id: string; name: string; scheduled: number; pending: number; published: number; drafts: number }[] }

export default function AnalyticsPage() {
  const { orgId, companyId, company } = useSession();
  const { scope, setScope, query } = useScope();
  const [days, setDays] = useState(30);
  const period = useMemo(() => {
    const a = new Date(); a.setHours(0, 0, 0, 0); const b = new Date(a); b.setDate(b.getDate() + 1); a.setDate(a.getDate() - days + 1);
    return `from=${a.toISOString()}&to=${b.toISOString()}`;
  }, [days]);
  const { data: d, error } = useApi<Dash>(orgId && companyId ? `/orgs/${orgId}/dashboard?${period}&${query}` : null);
  if (!companyId) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;
  const csv = () => {
    const rows = [['Day', 'Posts created', 'Posts published', 'AI tokens'], ...d!.daily.map((r) => [String(r.day).slice(0, 10), r.created, r.published, r.tokens])];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`\uFEFF${rows.map((r) => r.join(',')).join('\r\n')}`], { type: 'text/csv' })); a.download = `orbit-${scope === 'all' ? 'all-companies' : company!.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${days}-days.csv`; a.click();
  };
  const facts: [string, string][] = d ? [['Posts created', num(d.totals.created)], ['Written with AI', num(d.totals.ai_posts)], ['Published', num(d.totals.published)], ['Carousels', num(d.totals.designs)], ['AI pictures', num(d.totals.ai_images)], ['AI cost', money(d.ai.cost)]] : [];
  return (
    <div>
      <PageHeader title="Analytics" description="What your team produced and what AI used, counted from your own data." actions={<><Segmented label="Companies" value={scope} onChange={setScope} options={[{ id: 'one', label: 'This company' }, { id: 'all', label: 'All' }]} /><Select aria-label="Period" className="h-9 w-40" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></Select><Button variant="secondary" disabled={!d} onClick={csv}><Download className="h-4 w-4" /> CSV</Button></>} />
      <div className="mb-6"><Alert title="No audience numbers yet" action={<Link href="/accounts"><Button size="sm" variant="secondary">Social accounts</Button></Link>}>Followers, reach, likes and best times come from the platforms. They appear only after you connect an account. Orbit never shows made-up numbers.</Alert></div>
      {error && <Alert tone="red">{error}</Alert>}
      {!d && !error && <Skeleton className="h-96" />}
      {d && <div className="space-y-5">
        <Card className="grid grid-cols-2 divide-zinc-200 sm:grid-cols-3 lg:grid-cols-6 lg:divide-x dark:divide-ink-700">{facts.map(([l, v]) => <div key={l} className="px-5 py-4"><p className="text-[13px] text-zinc-600 dark:text-zinc-400">{l}</p><p className="mt-0.5 text-2xl font-semibold tabular-nums">{v}</p></div>)}</Card>
        <Card><CardHeader title="Posts per day" /><div className="px-5 pb-5"><DayBars rows={d.daily} series={[{ key: 'created', label: 'Created' }, { key: 'published', label: 'Published' }]} empty="No posts were created or published in this period." /></div></Card>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card><CardHeader title="AI tokens per day" description={`${num(d.ai.calls)} requests, ${num(d.ai.failures)} failed`} /><div className="px-5 pb-5"><DayBars rows={d.daily} series={[{ key: 'tokens', label: 'Tokens' }]} empty="AI was not used in this period." /></div></Card>
          <Card><CardHeader title="Posts by platform" description="Created in this period" /><div className="px-5 pb-5">{d.platforms.length ? <NamedBars rows={d.platforms.map((p) => ({ id: p.platform, label: platformName(p.platform), value: p.n }))} /> : <p className="text-sm text-zinc-500">No posts in this period.</p>}</div></Card>
          <Card><CardHeader title="Where posts stand now" /><div className="px-5 pb-5">{Object.keys(d.status).length ? <NamedBars rows={POST_STATUSES.filter((s) => d.status[s]).map((s) => ({ id: s, label: STATUS_LABEL[s], value: d.status[s] }))} /> : <p className="text-sm text-zinc-500">No posts yet.</p>}</div></Card>
          {scope === 'all' && <Card><CardHeader title="Companies" /><div className="overflow-x-auto px-5 pb-5"><table className="w-full text-sm"><thead><tr className="text-left text-[13px] text-zinc-500"><th className="pb-2 font-medium">Company</th><th className="pb-2 text-right font-medium">Drafts</th><th className="pb-2 text-right font-medium">To approve</th><th className="pb-2 text-right font-medium">Scheduled</th><th className="pb-2 text-right font-medium">Published</th></tr></thead><tbody className="divide-y divide-zinc-100 dark:divide-ink-800">{d.companies.map((c) => <tr key={c.id}><td className="py-2">{c.name}</td>{[c.drafts, c.pending, c.scheduled, c.published].map((n, i) => <td key={i} className="py-2 text-right tabular-nums">{n}</td>)}</tr>)}</tbody></table></div></Card>}
        </div>
      </div>}
    </div>
  );
}
