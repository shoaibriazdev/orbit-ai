'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { addDays, dateInZone, PLATFORMS, STATUS_LABEL, timeInZone, transitionPermission, zonedToUtc, type PostStatus } from '@aisos/core/content';
import { CompanyMark } from '@/components/company-mark';
import { PostStatusBadge, PostThumb, type Post } from '@/components/post-bits';
import { movePost, PostEditor } from '@/components/post-editor';
import { Alert, Button, Card, cn, Empty, IconButton, Modal, PageHeader, Segmented, Select, Skeleton, toast, toastError } from '@/components/ui';
import { api } from '@/lib/api';
import { platformName, when } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useScope } from '@/lib/scope';
import { store, stored, useSession } from '@/lib/session';

type View = 'month' | 'week' | 'day' | 'year' | 'list' | 'board';
interface Issue { kind: 'conflict' | 'duplicate' | 'gap'; postIds: string[]; date?: string; workspaceId: string; message: string }
const ZONES = [['Asia/Karachi', 'Pakistan'], ['America/New_York', 'US Eastern'], ['America/Chicago', 'US Central'], ['America/Denver', 'US Mountain'], ['America/Los_Angeles', 'US Pacific']] as const;
const BOARD: PostStatus[] = ['idea', 'draft', 'generated', 'pending_approval', 'approved', 'scheduled', 'published'];
const DOT: Record<PostStatus, string> = { idea: 'bg-zinc-400', draft: 'bg-zinc-400', generated: 'bg-ai-500', pending_approval: 'bg-amber-500', approved: 'bg-brand-400', scheduled: 'bg-brand-600', publishing: 'bg-brand-600', published: 'bg-emerald-600', failed: 'bg-red-600', archived: 'bg-zinc-300' };
const weekday = (d: string) => (new Date(`${d}T00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
const label = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(`${d}T00:00Z`));
const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const addMonths = (d: string, n: number) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 10);

export default function CalendarPage() {
  const { orgId, companyId, company, companies, can } = useSession();
  const { scope, setScope, query } = useScope();
  const [view, setViewState] = useState<View>('month');
  const [tz, setTz] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [platform, setPlatform] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [drag, setDrag] = useState<Post | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [checks, setChecks] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const v = stored('orbit.calendar') as View | null; if (v) setViewState(v); else if (innerWidth < 700) setViewState('list'); }, []);
  const setView = (v: View) => { store('orbit.calendar', v); setViewState(v); };
  const zone = tz ?? company?.timezone ?? 'UTC';
  const today = dateInZone(new Date(), zone);
  const cur = day ?? today;
  const [from, to] = useMemo(() => {
    if (view === 'month') { const a = addDays(monthStart(cur), -weekday(monthStart(cur))); return [a, addDays(a, 41)]; }
    if (view === 'week') { const a = addDays(cur, -weekday(cur)); return [a, addDays(a, 6)]; }
    if (view === 'day') return [cur, cur];
    if (view === 'year') return [`${cur.slice(0, 4)}-01-01`, `${cur.slice(0, 4)}-12-31`];
    return [monthStart(cur), addDays(addMonths(cur, 1), -1)];
  }, [view, cur]);
  const range = `from=${zonedToUtc(from, '00:00', zone).toISOString()}&to=${zonedToUtc(addDays(to, 1), '00:00', zone).toISOString()}`;
  const ready = orgId && companyId;
  const list = useApi<{ posts: Post[] }>(ready ? `/orgs/${orgId}/posts?order=scheduled&limit=500&${[query, view === 'board' ? '' : range, platform && `platform=${platform}`].filter(Boolean).join('&')}` : null);
  const issues = useApi<{ issues: Issue[] }>(ready && view !== 'board' ? `/orgs/${orgId}/calendar/issues?from=${from}&to=${to}&tz=${encodeURIComponent(zone)}${query ? `&${query}` : ''}` : null);
  const posts = list.data?.posts ?? [];
  const byDay = useMemo(() => { const m = new Map<string, Post[]>(); for (const p of posts) if (p.scheduledAt) { const d = dateInZone(new Date(p.scheduledAt), zone); m.set(d, [...(m.get(d) ?? []), p]); } return m; }, [posts, zone]);
  const bad = new Set(issues.data?.issues.flatMap((i) => i.postIds));
  const reload = async () => { await Promise.all([list.reload(), issues.reload()]); };
  const company_ = (p: Post) => companies.find((c) => c.id === p.workspaceId);

  if (!ready) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;
  const movable = (p: Post) => !['published', 'publishing', 'archived'].includes(p.status) && can(p.status === 'scheduled' ? 'content.schedule' : 'content.write');
  const dropDay = async (d: string) => {
    const p = drag; setDrag(null); setOver(null);
    if (!p?.scheduledAt || dateInZone(new Date(p.scheduledAt), zone) === d) return;
    const old = p.scheduledAt, at = zonedToUtc(d, timeInZone(new Date(old), zone), zone).toISOString();
    const put = (iso: string) => api(`/orgs/${orgId}/posts/${p.id}`, { method: 'PATCH', body: { scheduledAt: iso } });
    list.setData({ posts: posts.map((x) => (x.id === p.id ? { ...x, scheduledAt: at } : x)) });
    try { await put(at); toast(`Moved to ${label(d, { weekday: 'short', day: 'numeric', month: 'short' })}`, 'ok', { label: 'Undo', run: () => void put(old).then(reload).catch(toastError) }); } catch (e) { toastError(e); }
    await reload();
  };
  const dropStatus = async (s: PostStatus) => {
    const p = drag; setDrag(null); setOver(null);
    if (!p || p.status === s) return;
    if (!transitionPermission(p.status, s)) { toast(`A post cannot go from ${STATUS_LABEL[p.status]} to ${STATUS_LABEL[s]}`, 'error'); return; }
    if (s === 'scheduled' && !p.scheduledAt) { setOpen(p.id); toast('Choose a time first'); return; }
    if (await movePost(orgId, p, s)) await list.reload();
  };
  const shift = async (n: number) => {
    const ids = posts.filter((p) => p.scheduledAt && movable(p)).map((p) => p.id).slice(0, 100);
    if (!ids.length) return;
    setBusy(true);
    try { const r = await api<{ results: { ok: boolean; message?: string }[] }>(`/orgs/${orgId}/posts/bulk`, { body: { ids, shiftDays: n } }); const no = r.results.filter((x) => !x.ok); toast(no.length ? `${ids.length - no.length} moved, ${no.length} not: ${no[0].message}` : `${ids.length} posts moved by one day`, no.length ? 'error' : 'ok', { label: 'Undo', run: () => void api(`/orgs/${orgId}/posts/bulk`, { body: { ids: ids.filter((_, i) => r.results[i].ok), shiftDays: -n } }).then(reload) }); await reload(); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const step = (n: number) => setDay(view === 'week' ? addDays(cur, 7 * n) : view === 'day' ? addDays(cur, n) : view === 'year' ? `${+cur.slice(0, 4) + n}-01-01` : addMonths(cur, n));
  const title = view === 'day' ? label(cur, { weekday: 'long', day: 'numeric', month: 'long' }) : view === 'week' ? `${label(from, { day: 'numeric', month: 'short' })} to ${label(to, { day: 'numeric', month: 'short', year: 'numeric' })}` : view === 'year' ? cur.slice(0, 4) : view === 'board' ? 'All open posts' : label(cur, { month: 'long', year: 'numeric' });

  const Chip = ({ p, big }: { p: Post; big?: boolean }) => {
    const c = company_(p);
    return (
      <button type="button" draggable={movable(p)} onDragStart={(e) => { setDrag(p); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { setDrag(null); setOver(null); }} onClick={() => setOpen(p.id)} title={`${p.title}\n${platformName(p.platform)}, ${STATUS_LABEL[p.status]}`}
        className={cn('flex w-full items-center gap-1.5 rounded-md border border-zinc-200 bg-white text-left text-xs hover:border-brand-400 dark:border-ink-700 dark:bg-ink-850', big ? 'gap-2.5 p-2' : 'px-1.5 py-1', movable(p) && 'cursor-grab active:cursor-grabbing', drag?.id === p.id && 'opacity-40')}>
        {big ? <PostThumb post={p} className="h-10 w-10 rounded" /> : <span className={cn('h-2 w-2 shrink-0 rounded-full', DOT[p.status])} />}
        <span className={cn('min-w-0 flex-1', !big && 'truncate')}>{p.scheduledAt && <span className="mr-1 tabular-nums text-zinc-500 dark:text-zinc-400">{timeInZone(new Date(p.scheduledAt), zone)}</span>}<span dir="auto" className={cn('font-medium', big && 'line-clamp-2')}>{p.title}</span>{big && <span className="block text-zinc-500 dark:text-zinc-400">{platformName(p.platform)}</span>}</span>
        {bad.has(p.id) && <AlertTriangle aria-label="Has a warning" className="h-3 w-3 shrink-0 text-amber-600" />}
        {scope === 'all' && c && <CompanyMark company={c} size="xs" />}
      </button>
    );
  };
  const target = (key: string, drop: () => void) => ({ onDragOver: (e: React.DragEvent) => { if (drag) { e.preventDefault(); setOver(key); } }, onDrop: (e: React.DragEvent) => { e.preventDefault(); drop(); } });
  const days = Array.from({ length: view === 'month' ? 42 : 7 }, (_, i) => addDays(from, i));
  const problems = issues.data?.issues ?? [];

  return (
    <div>
      <PageHeader title="Content Calendar" description="Drag a post to another day. Times follow the zone you choose." actions={can('content.write') && <Link href="/generate"><Button variant="ai"><Sparkles className="h-4 w-4" /> Fill the calendar</Button></Link>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented label="View" value={view} onChange={setView} options={[{ id: 'month', label: 'Month' }, { id: 'week', label: 'Week' }, { id: 'day', label: 'Day' }, { id: 'year', label: 'Year' }, { id: 'list', label: 'List' }, { id: 'board', label: 'Board' }]} />
        <Segmented label="Companies" value={scope} onChange={setScope} options={[{ id: 'one', label: 'This company' }, { id: 'all', label: 'All' }]} />
        <Select aria-label="Platform" className="h-9 w-36" value={platform} onChange={(e) => setPlatform(e.target.value)}><option value="">Any platform</option>{PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        <Select aria-label="Time zone" className="h-9 w-44" value={zone} onChange={(e) => setTz(e.target.value)}>{!ZONES.some(([z]) => z === zone) && <option value={zone}>{zone}</option>}{ZONES.map(([z, l]) => <option key={z} value={z}>{l} time</option>)}</Select>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-1">
        {view !== 'board' && <><IconButton label="Earlier" onClick={() => step(-1)}><ChevronLeft /></IconButton><IconButton label="Later" onClick={() => step(1)}><ChevronRight /></IconButton></>}
        <h2 className="ml-1 text-base font-semibold">{title}</h2>
        {view !== 'board' && cur !== today && <Button size="sm" variant="ghost" onClick={() => setDay(null)}>Today</Button>}
        <span className="ml-auto flex items-center gap-2">
          {view !== 'board' && view !== 'year' && can('content.write') && posts.length > 1 && <Button size="sm" variant="ghost" loading={busy} onClick={() => shift(1)}>Move all by a day</Button>}
          {problems.length > 0 && <Button size="sm" variant="secondary" onClick={() => setChecks(true)}><AlertTriangle className="h-4 w-4 text-amber-600" /> {problems.length} to check</Button>}
        </span>
      </div>
      {list.error && <Alert tone="red">{list.error}</Alert>}
      {!list.data && !list.error && <Skeleton className="h-[36rem]" />}

      {list.data && (view === 'month' || view === 'week') && (
        <div className="overflow-x-auto"><div className="grid min-w-[44rem] grid-cols-7 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-200 gap-px dark:border-ink-700 dark:bg-ink-700">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="bg-zinc-50 px-2 py-1.5 text-xs font-medium text-zinc-500 dark:bg-ink-900 dark:text-zinc-400">{d}</div>)}
          {days.map((d) => { const items = byDay.get(d) ?? [], max = view === 'week' ? 50 : 3; return (
            <div key={d} {...target(d, () => void dropDay(d))} className={cn('space-y-1 p-1.5', view === 'week' ? 'min-h-96' : 'min-h-28', over === d ? 'bg-brand-50 dark:bg-brand-500/20' : view === 'month' && d.slice(0, 7) !== cur.slice(0, 7) ? 'bg-zinc-50 dark:bg-ink-950' : 'bg-white dark:bg-ink-900')}>
              <button type="button" aria-label={`Open ${label(d, { day: 'numeric', month: 'long' })}`} onClick={() => { setDay(d); setView('day'); }} className={cn('flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs tabular-nums hover:bg-zinc-100 dark:hover:bg-ink-800', d === today ? 'bg-brand-600 font-semibold text-white hover:bg-brand-700' : 'text-zinc-600 dark:text-zinc-400')}>{+d.slice(8)}</button>
              {items.slice(0, max).map((p) => <Chip key={p.id} p={p} big={view === 'week'} />)}
              {items.length > max && <button type="button" onClick={() => { setDay(d); setView('day'); }} className="px-1.5 text-xs font-medium text-brand-700 hover:underline dark:text-brand-300">{items.length - max} more</button>}
            </div>); })}
        </div></div>
      )}
      {list.data && view === 'day' && <Card className="divide-y divide-zinc-100 dark:divide-ink-800">{Array.from({ length: 24 }, (_, h) => { const items = (byDay.get(cur) ?? []).filter((p) => +timeInZone(new Date(p.scheduledAt!), zone).slice(0, 2) === h); if (!items.length && (h < 7 || h > 21)) return null; return <div key={h} className="flex min-h-12 gap-4 px-4 py-2"><span className="w-12 pt-1 text-xs tabular-nums text-zinc-500">{String(h).padStart(2, '0')}:00</span><div className="max-w-xl flex-1 space-y-1">{items.map((p) => <Chip key={p.id} p={p} big />)}</div></div>; })}</Card>}
      {list.data && view === 'year' && <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 12 }, (_, i) => { const m = `${cur.slice(0, 4)}-${String(i + 1).padStart(2, '0')}-01`, n = new Date(Date.UTC(+m.slice(0, 4), i + 1, 0)).getUTCDate(); return <div key={m}><button type="button" onClick={() => { setDay(m); setView('month'); }} className="mb-2 text-sm font-semibold hover:underline">{label(m, { month: 'long' })}</button><div className="grid grid-cols-7 gap-1">{Array.from({ length: weekday(m) }, (_, x) => <span key={x} />)}{Array.from({ length: n }, (_, x) => { const d = addDays(m, x), c = byDay.get(d)?.length ?? 0; return <button key={d} type="button" title={`${label(d, { day: 'numeric', month: 'short' })}: ${c} posts`} onClick={() => { setDay(d); setView('day'); }} className={cn('flex aspect-square items-center justify-center rounded text-[10px] tabular-nums', c > 2 ? 'bg-brand-700 text-white' : c > 1 ? 'bg-brand-500 text-white' : c ? 'bg-brand-200 text-brand-900' : 'bg-zinc-100 text-zinc-500 dark:bg-ink-800', d === today && 'outline outline-2 outline-brand-600')}>{x + 1}</button>; })}</div></div>; })}</div>}
      {list.data && view === 'list' && (posts.length === 0 ? <Empty title="Nothing planned this month">Create posts with AI or give a draft a date.</Empty> : <div className="space-y-5">{[...byDay].map(([d, items]) => <section key={d}><h3 className={cn('mb-2 text-sm font-semibold', d === today && 'text-brand-700 dark:text-brand-300')}>{label(d, { weekday: 'long', day: 'numeric', month: 'long' })}</h3><Card className="divide-y divide-zinc-100 dark:divide-ink-800">{items.map((p) => <button key={p.id} type="button" onClick={() => setOpen(p.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-ink-850"><span className="w-12 text-sm tabular-nums">{timeInZone(new Date(p.scheduledAt!), zone)}</span><span dir="auto" className="min-w-0 flex-1 truncate text-sm font-medium">{p.title}</span><span className="hidden text-[13px] text-zinc-500 sm:inline">{platformName(p.platform)}</span><PostStatusBadge status={p.status} /></button>)}</Card></section>)}</div>)}
      {list.data && view === 'board' && <div className="scroll-thin flex gap-3 overflow-x-auto pb-3">{BOARD.map((s) => { const items = posts.filter((p) => p.status === s); return <section key={s} {...target(s, () => void dropStatus(s))} className={cn('w-60 shrink-0 rounded-xl p-2', over === s ? 'bg-brand-50 dark:bg-brand-500/20' : 'bg-zinc-100 dark:bg-ink-900')}><h3 className="flex items-center gap-2 px-1.5 pb-2 pt-1 text-[13px] font-semibold"><span className={cn('h-2 w-2 rounded-full', DOT[s])} />{STATUS_LABEL[s]}<span className="ml-auto font-normal tabular-nums text-zinc-500">{items.length}</span></h3><div className="min-h-24 space-y-1.5">{items.slice(0, 40).map((p) => <Chip key={p.id} p={p} big />)}</div></section>; })}</div>}
      {view !== 'board' && list.data && <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">{BOARD.slice(1).map((s) => <span key={s} className="flex items-center gap-1.5"><span className={cn('h-2 w-2 rounded-full', DOT[s])} />{STATUS_LABEL[s]}</span>)}</p>}

      <Modal open={checks} onClose={() => setChecks(false)} title="Worth a look" size="sm"><ul className="space-y-3">{problems.map((i, n) => <li key={n} className="text-sm"><span className="block text-xs font-medium text-zinc-500">{{ conflict: 'Too close together', duplicate: 'Almost the same text', gap: 'Empty day' }[i.kind]}{scope === 'all' && `, ${companies.find((c) => c.id === i.workspaceId)?.name}`}</span><span dir="auto">{i.kind === 'gap' ? label(i.date!, { weekday: 'long', day: 'numeric', month: 'long' }) : i.message}</span>{i.postIds[0] && <button type="button" onClick={() => { setChecks(false); setOpen(i.postIds[1] ?? i.postIds[0]); }} className="ml-2 font-medium text-brand-700 hover:underline dark:text-brand-300">Open</button>}</li>)}</ul></Modal>
      <PostEditor id={open} onClose={() => setOpen(null)} onChanged={reload} />
      <span className="sr-only" aria-live="polite">{drag ? `Moving ${drag.title}` : ''}{over && drag ? when(drag.scheduledAt, zone) : ''}</span>
    </div>
  );
}
