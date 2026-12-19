'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Check, Loader2, Sparkles } from 'lucide-react';
import { dateInZone, PLATFORMS } from '@aisos/core/content';
import { PlatformTag, PostStatusBadge, PostThumb, type Post } from '@/components/post-bits';
import { PostEditor } from '@/components/post-editor';
import { Alert, ask, Badge, Button, Card, cn, Empty, Field, Input, PageHeader, Select, Skeleton, Textarea, toastError } from '@/components/ui';
import { api, ApiError, timeAgo } from '@/lib/api';
import { LANGUAGES, languageName, textDir, when } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface Campaign { id: string; name: string; brief: string; goal: string | null; platforms: string[]; startDate: string; days: number; postCount: number; postsWritten: number; plan: { strategy?: string; pillars?: string[]; videoScript?: string; voiceScript?: string; blogIdeas?: string[] } | null; status: string; progress: number; stage: string | null; error: string | null; createdAt: string }
const BUSY = ['queued', 'running'];
const EXAMPLES: Record<string, string[]> = {
  healthcare: ['Teach clinic managers how to prevent claim denials', 'Explain what happens in a billing review, step by step'],
  news: ['Simple ways to save water at home', 'What readers should know before sharing a news link'],
  general: ['Introduce our main service to new customers', 'Answer the five questions customers ask most'],
};

export default function GeneratePage() {
  const { orgId, companyId, company, can } = useSession();
  const list = useApi<{ campaigns: Campaign[] }>(orgId && companyId ? `/orgs/${orgId}/campaigns?workspaceId=${companyId}` : null);
  const [id, setId] = useState<string | null>(null);
  const tz = company?.timezone ?? 'UTC';
  const [f, setF] = useState({ brief: '', goal: '', platforms: ['facebook', 'instagram', 'linkedin'], language: '', days: 14, postCount: 8, startDate: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => { setId(null); }, [companyId]);
  if (!companyId || !company) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;
  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const r = await api<{ campaign: Campaign }>(`/orgs/${orgId}/workspaces/${companyId}/campaigns`, { body: { ...f, goal: f.goal || undefined, language: f.language || languageName(company.defaultLanguage), startDate: f.startDate || dateInZone(new Date(Date.now() + 864e5), tz) } });
      setId(r.campaign.id); await list.reload();
    } catch (err) { setError(err as ApiError); } finally { setBusy(false); }
  };
  return (
    <div>
      <PageHeader title="AI Post Generator" description={`One brief becomes a plan, posts and dates for ${company.name}.`} actions={id && <Button variant="secondary" onClick={() => setId(null)}>New brief</Button>} />
      <div className="grid gap-8 lg:grid-cols-[1fr_17rem]">
        {id ? <Result key={id} id={id} tz={tz} onChanged={list.reload} /> : can('content.write') && can('ai.use') ? (
          <form onSubmit={create} className="max-w-2xl space-y-5">
            <Field label="What do you want to tell people?" hint="The AI also reads this company's brand kit and knowledge. It marks every number it cannot confirm."><Textarea required minLength={5} autoFocus {...textDir(f.brief)} className="min-h-32 text-[15px]" value={f.brief} onChange={(e) => setF({ ...f, brief: e.target.value })} /></Field>
            {!f.brief && <div className="-mt-2 flex flex-wrap gap-x-4 gap-y-1">{EXAMPLES[company.contentPolicy ?? 'general'].map((x) => <button key={x} type="button" onClick={() => setF({ ...f, brief: x })} className="text-left text-[13px] font-medium text-ai-700 hover:underline dark:text-ai-300">{x}</button>)}</div>}
            <fieldset><legend className="mb-2 text-[13px] font-medium text-zinc-700 dark:text-zinc-300">Platforms</legend><div className="flex flex-wrap gap-1.5">{PLATFORMS.map((p) => { const on = f.platforms.includes(p.id); return <button key={p.id} type="button" aria-pressed={on} onClick={() => setF({ ...f, platforms: on ? f.platforms.filter((x) => x !== p.id) : [...f.platforms, p.id] })} className={cn('flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm', on ? 'border-brand-600 bg-brand-50 text-brand-800 dark:bg-brand-500/20 dark:text-brand-100' : 'border-zinc-200 text-zinc-600 hover:border-zinc-300 dark:border-ink-700 dark:text-zinc-400')}>{on && <Check className="h-3.5 w-3.5" />}{p.name}</button>; })}</div></fieldset>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Posts"><Input type="number" min={1} max={30} value={f.postCount} onChange={(e) => setF({ ...f, postCount: Number(e.target.value) })} /></Field>
              <Field label="Over days"><Input type="number" min={1} max={60} value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })} /></Field>
              <Field label="Starting"><Input type="date" value={f.startDate || dateInZone(new Date(Date.now() + 864e5), tz)} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></Field>
              <Field label="Language"><Select value={f.language || languageName(company.defaultLanguage)} onChange={(e) => setF({ ...f, language: e.target.value })}>{[...new Set([languageName(company.defaultLanguage), ...LANGUAGES])].map((l) => <option key={l}>{l}</option>)}</Select></Field>
            </div>
            <Field label="Goal (optional)"><Input placeholder="For example: more calls from clinic owners" value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })} /></Field>
            {error && <Alert tone="red">{error.message}</Alert>}
            <Button type="submit" variant="ai" loading={busy} disabled={!f.platforms.length}>{!busy && <Sparkles className="h-4 w-4" />} Create {f.postCount} posts</Button>
            <p className="text-[13px] text-zinc-500 dark:text-zinc-400">Everything starts as a draft. Nothing is published without a person.</p>
          </form>
        ) : <Alert>Your role can read campaigns but not create them.</Alert>}
        <aside>
          <h2 className="mb-3 text-sm font-semibold">Campaigns</h2>
          {!list.data && <Skeleton className="h-32" />}
          {list.data?.campaigns.length === 0 && <p className="text-[13px] text-zinc-500 dark:text-zinc-400">Your campaigns are listed here.</p>}
          <ul className="space-y-1">{list.data?.campaigns.map((c) => <li key={c.id}><button type="button" onClick={() => setId(c.id)} className={cn('w-full rounded-lg px-3 py-2 text-left', id === c.id ? 'bg-brand-50 dark:bg-brand-500/20' : 'hover:bg-zinc-100 dark:hover:bg-ink-800')}><span dir="auto" className="block truncate text-sm font-medium">{c.name}</span><span className="text-xs text-zinc-500 dark:text-zinc-400">{BUSY.includes(c.status) ? `Working, ${c.progress}%` : c.status === 'waiting' ? 'Waiting for the free limit' : c.status === 'failed' ? 'Stopped' : `${c.postsWritten} posts`}, {timeAgo(c.createdAt)}</span></button></li>)}</ul>
        </aside>
      </div>
    </div>
  );
}

function Result({ id, tz, onChanged }: { id: string; tz: string; onChanged: () => void }) {
  const { orgId, can } = useSession();
  const c = useApi<{ campaign: Campaign }>(`/orgs/${orgId}/campaigns/${id}`);
  const posts = useApi<{ posts: Post[] }>(`/orgs/${orgId}/posts?campaignId=${id}&order=scheduled`);
  const [open, setOpen] = useState<string | null>(null);
  const k = c.data?.campaign;
  const working = !!k && BUSY.includes(k.status);
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => { void c.reload(); void posts.reload(); }, 2500);
    return () => { clearInterval(t); onChanged(); };
  }, [working]); // eslint-disable-line react-hooks/exhaustive-deps
  if (c.error) return <Alert tone="red">{c.error}</Alert>;
  if (!k) return <Skeleton className="h-80" />;
  const act = async (a: 'resume' | 'archive') => {
    if (a === 'archive' && (await ask({ title: 'Archive this campaign?', confirm: 'Archive', body: <p>Its posts stay in Content Studio.</p> })) === null) return;
    try { await api(`/orgs/${orgId}/campaigns/${id}/${a}`, { body: {} }); await c.reload(); onChanged(); } catch (e) { toastError(e); }
  };
  const p = k.plan;
  const Text = ({ title, body }: { title: string; body?: string }) => body ? <details className="border-t border-zinc-200 py-3 dark:border-ink-700"><summary className="cursor-pointer text-sm font-medium">{title}</summary><p {...textDir(body)} className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{body}</p></details> : null;
  return (
    <div className="min-w-0">
      <div className="mb-5"><h2 dir="auto" className="text-lg font-semibold">{k.name}</h2><p dir="auto" className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{k.brief}</p></div>
      {working && <Card className="mb-5 p-4"><p role="status" className="flex items-center gap-2 text-sm font-medium"><Loader2 className="h-4 w-4 animate-spin text-ai-600" />{k.stage ?? 'Starting'}</p><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-ink-800"><div className="h-full rounded-full bg-ai-600 transition-all" style={{ width: `${Math.max(4, k.progress)}%` }} /></div><p className="mt-2 text-xs text-zinc-500">You can leave this page. The work goes on.</p></Card>}
      {(k.status === 'failed' || k.status === 'waiting') && <div className="mb-5"><Alert tone={k.status === 'failed' ? 'red' : 'amber'} title={k.status === 'failed' ? 'The campaign stopped' : 'Waiting for the free limit'} action={<Button size="sm" variant="secondary" onClick={() => act('resume')}>Continue now</Button>}>{k.error} Finished posts are kept.</Alert></div>}
      {p?.strategy && <p {...textDir(p.strategy)} className="mb-3 max-w-prose text-[15px] leading-relaxed">{p.strategy}</p>}
      {!!p?.pillars?.length && <div className="mb-5 flex flex-wrap gap-1.5">{p.pillars.map((x) => <Badge key={x}>{x}</Badge>)}</div>}
      <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">{posts.data?.posts.length ?? 0} of {k.postCount} posts</h3><span className="flex gap-2"><Link href="/calendar" className="text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-300">See in the calendar</Link></span></div>
      <Card className="divide-y divide-zinc-100 dark:divide-ink-800">
        {posts.data?.posts.map((x) => <button key={x.id} type="button" onClick={() => setOpen(x.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-zinc-50 dark:hover:bg-ink-850"><PostThumb post={x} className="h-11 w-11 rounded-md" /><span className="min-w-0 flex-1"><span dir="auto" className="block truncate text-sm font-medium">{x.title}</span><span className="text-[13px] text-zinc-500 dark:text-zinc-400">{when(x.scheduledAt, tz)}, <PlatformTag id={x.platform} /></span></span>{x.flags.some((f) => f.severity !== 'info') && <Badge tone="amber">Check</Badge>}<PostStatusBadge status={x.status} /></button>)}
        {posts.data?.posts.length === 0 && <p className="px-4 py-6 text-sm text-zinc-500">The first post appears here soon.</p>}
      </Card>
      <div className="mt-6"><Text title="Video script" body={p?.videoScript} /><Text title="Voiceover script" body={p?.voiceScript} /><Text title="Blog ideas" body={p?.blogIdeas?.map((b) => `• ${b}`).join('\n')} /></div>
      {!working && can('content.write') && <Button className="mt-4" size="sm" variant="ghost" onClick={() => act('archive')}>Archive campaign</Button>}
      <PostEditor id={open} onClose={() => setOpen(null)} onChanged={posts.reload} />
    </div>
  );
}
