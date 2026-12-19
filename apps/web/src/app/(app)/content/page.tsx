'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { FileText, Plus, Sparkles } from 'lucide-react';
import { PLATFORMS, POST_STATUSES, STATUS_LABEL } from '@aisos/core/content';
import { CompanyMark } from '@/components/company-mark';
import { PlatformTag, PostStatusBadge, PostThumb, type Post } from '@/components/post-bits';
import { PostEditor } from '@/components/post-editor';
import { Alert, Button, Card, Empty, Field, Input, Modal, PageHeader, Segmented, Select, Skeleton, toast, toastError } from '@/components/ui';
import { api } from '@/lib/api';
import { languageName, when } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useScope } from '@/lib/scope';
import { useSession } from '@/lib/session';

export default function ContentPage() {
  const { orgId, companyId, company, companies, can } = useSession();
  const { scope, setScope, query } = useScope();
  const [f, setF] = useState({ status: '', platform: '', campaignId: '', q: '' });
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [n, setN] = useState({ title: '', platform: 'instagram', status: 'draft' });
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setF((x) => ({ ...x, status: q.get('status') ?? '', campaignId: q.get('campaign') ?? '' }));
    setOpen(q.get('post')); if (q.get('new')) setCreating(true);
  }, []);
  const params = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && (k !== 'q' || v.length > 1)));
  const posts = useApi<{ posts: Post[] }>(orgId && companyId ? `/orgs/${orgId}/posts?${[query, params].filter(Boolean).join('&')}` : null);
  const camps = useApi<{ campaigns: { id: string; name: string }[] }>(orgId && companyId ? `/orgs/${orgId}/campaigns?${query}` : null);
  useEffect(() => setSel([]), [posts.data]);
  const show = (id: string | null) => { setOpen(id); history.replaceState(null, '', id ? `/content?post=${id}` : '/content'); };
  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { const r = await api<{ post: Post }>(`/orgs/${orgId}/workspaces/${companyId}/posts`, { body: { ...n, language: languageName(company?.defaultLanguage) } }); setCreating(false); setN({ ...n, title: '' }); await posts.reload(); show(r.post.id); } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  const bulk = async (to: string) => {
    setBusy(true);
    try {
      const { results } = await api<{ results: { ok: boolean; message?: string }[] }>(`/orgs/${orgId}/posts/bulk`, { body: { ids: sel, to } });
      const bad = results.filter((r) => !r.ok);
      toast(bad.length ? `${results.length - bad.length} done, ${bad.length} not: ${bad[0].message}` : `${results.length} done`, bad.length ? 'error' : 'ok');
      await posts.reload();
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  if (!companyId) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;
  const list = posts.data?.posts;
  return (
    <div>
      <PageHeader title="Content Studio" description="Every post, from first idea to published." actions={can('content.write') && <><Button variant="secondary" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> New post</Button><Link href="/generate"><Button variant="ai"><Sparkles className="h-4 w-4" /> Create with AI</Button></Link></>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented label="Companies" value={scope} onChange={setScope} options={[{ id: 'one', label: 'This company' }, { id: 'all', label: 'All' }]} />
        <Input aria-label="Search posts" className="h-9 w-52" placeholder="Search posts" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <Select aria-label="Status" className="h-9 w-40" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Any status</option>{POST_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</Select>
        <Select aria-label="Platform" className="h-9 w-40" value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })}><option value="">Any platform</option>{PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        {!!camps.data?.campaigns.length && <Select aria-label="Campaign" className="h-9 w-52" value={f.campaignId} onChange={(e) => setF({ ...f, campaignId: e.target.value })}><option value="">Any campaign</option>{camps.data.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
      </div>
      {sel.length > 0 && <div className="sticky top-20 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm shadow-pop dark:border-ink-700 dark:bg-ink-850"><span className="mr-auto">{sel.length} selected</span><Button size="sm" variant="secondary" disabled={busy} onClick={() => bulk('pending_approval')}>Send for approval</Button>{can('content.schedule') && <Button size="sm" variant="secondary" disabled={busy} onClick={() => bulk('scheduled')}>Schedule</Button>}<Button size="sm" variant="ghost" disabled={busy} onClick={() => bulk('archived')}>Archive</Button></div>}
      {posts.error && <Alert tone="red">{posts.error}</Alert>}
      {!list && !posts.error && <Skeleton className="h-80" />}
      {list?.length === 0 && <Empty icon={<FileText />} title={params.size ? 'No post matches' : 'No posts yet'} action={!params.size && can('content.write') && <Link href="/generate"><Button variant="ai">Create with AI</Button></Link>}>{params.size ? 'Change the filters to see more.' : 'One short brief is enough for a full plan with captions and dates.'}</Empty>}
      {!!list?.length && (
        <Card className="divide-y divide-zinc-100 dark:divide-ink-800">
          {list.map((p) => {
            const c = companies.find((x) => x.id === p.workspaceId);
            return (
              <div key={p.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-zinc-50 dark:hover:bg-ink-850">
                {can('content.write') && <input type="checkbox" aria-label={`Select ${p.title}`} className="accent-brand-600" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} />}
                <button type="button" onClick={() => show(p.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <PostThumb post={p} className="h-11 w-11 rounded-md" />
                  <span className="min-w-0 flex-1"><span dir="auto" className="block truncate text-sm font-medium">{p.title}</span><span dir="auto" className="block truncate text-[13px] text-zinc-500 dark:text-zinc-400">{p.caption || 'No caption yet'}</span></span>
                  {scope === 'all' && c && <CompanyMark company={c} size="sm" />}
                  <PlatformTag id={p.platform} className="hidden w-28 md:block" />
                  <span className="hidden w-32 text-[13px] tabular-nums text-zinc-600 lg:block dark:text-zinc-400">{when(p.scheduledAt, c?.timezone)}</span>
                  <span className="w-32 text-right"><PostStatusBadge status={p.status} /></span>
                </button>
              </div>
            );
          })}
        </Card>
      )}
      <PostEditor id={open} onClose={() => show(null)} onChanged={posts.reload} />
      <Modal open={creating} onClose={() => setCreating(false)} title={`New post for ${company?.name}`} size="sm">
        <form onSubmit={create} className="space-y-4">
          <Field label="Title" hint="Only your team sees it."><Input required autoFocus maxLength={200} value={n.title} onChange={(e) => setN({ ...n, title: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Platform"><Select value={n.platform} onChange={(e) => setN({ ...n, platform: e.target.value })}>{PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field><Field label="Start as"><Select value={n.status} onChange={(e) => setN({ ...n, status: e.target.value })}><option value="draft">Draft</option><option value="idea">Idea</option></Select></Field></div>
          <Button type="submit" loading={busy} className="w-full">Create post</Button>
        </form>
      </Modal>
    </div>
  );
}
