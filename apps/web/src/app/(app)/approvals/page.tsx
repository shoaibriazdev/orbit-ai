'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { composeCaption } from '@aisos/core/content';
import { CompanyMark } from '@/components/company-mark';
import { Flags, PostPreview, PostStatusBadge, type Post } from '@/components/post-bits';
import { movePost, PostEditor } from '@/components/post-editor';
import { Alert, ask, Button, cn, Empty, PageHeader, Segmented, Skeleton, toast } from '@/components/ui';
import { platformName, when } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useScope } from '@/lib/scope';
import { useSession } from '@/lib/session';

export default function ApprovalsPage() {
  const { orgId, companyId, companies, can } = useSession();
  const { scope, setScope, query } = useScope();
  const list = useApi<{ posts: Post[] }>(orgId && companyId ? `/orgs/${orgId}/posts?status=pending_approval&order=scheduled&${query}` : null);
  const [id, setId] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const posts = list.data?.posts ?? [];
  const p = posts.find((x) => x.id === id) ?? posts[0];
  const c = companies.find((x) => x.id === p?.workspaceId);
  useEffect(() => { const q = new URLSearchParams(location.search).get('post'); if (q) setId(q); }, []);
  const act = async (kind: 'approve' | 'changes' | 'reject') => {
    let extra = {};
    if (kind !== 'approve') {
      const note = await ask({ title: kind === 'reject' ? 'Reject this post?' : 'What should change?', confirm: kind === 'reject' ? 'Reject' : 'Send back', danger: kind === 'reject', input: { label: kind === 'reject' ? 'Reason' : 'Your note to the writer', required: true } });
      if (!note) return;
      extra = { note, rejected: kind === 'reject' };
    }
    setBusy(true);
    const i = posts.indexOf(p!), next = posts[i + 1] ?? posts[i - 1];
    if (await movePost(orgId!, p!, kind === 'approve' ? 'approved' : 'draft', extra)) { toast(kind === 'approve' ? 'Approved' : 'Sent back to the writer'); setId(next?.id ?? null); await list.reload(); }
    setBusy(false);
  };
  return (
    <div>
      <PageHeader title="Approval Center" description="Read it as your audience will. Check every marked claim." actions={<Segmented label="Companies" value={scope} onChange={setScope} options={[{ id: 'one', label: 'This company' }, { id: 'all', label: 'All' }]} />} />
      {list.error && <Alert tone="red">{list.error}</Alert>}
      {!list.data && !list.error && <Skeleton className="h-96" />}
      {list.data && !p && <Empty icon={<CheckCircle2 />} title="Nothing is waiting">Posts arrive here when a writer sends them for approval.</Empty>}
      {p && (
        <div className="grid gap-8 lg:grid-cols-[18rem_1fr]">
          <ul className="space-y-1">{posts.map((x) => { const co = companies.find((y) => y.id === x.workspaceId); return <li key={x.id}><button type="button" aria-current={x.id === p.id} onClick={() => setId(x.id)} className={cn('flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left', x.id === p.id ? 'bg-brand-50 dark:bg-brand-500/20' : 'hover:bg-zinc-100 dark:hover:bg-ink-800')}>{scope === 'all' && co && <CompanyMark company={co} size="sm" />}<span className="min-w-0"><span dir="auto" className="block truncate text-sm font-medium">{x.title}</span><span className="text-xs text-zinc-500 dark:text-zinc-400">{platformName(x.platform)}, {when(x.scheduledAt, co?.timezone)}</span></span></button></li>; })}</ul>
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,26rem)_1fr]">
            <PostPreview text={composeCaption(p)} name={c?.name ?? ''} mark={c && <CompanyMark company={c} size="sm" />} images={p.media.map((m) => m.thumbUrl)} />
            <div className="space-y-5">
              <div><h2 dir="auto" className="text-lg font-semibold">{p.title}</h2><p className="mt-1 flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400"><PostStatusBadge status={p.status} />{platformName(p.platform)}, planned for {when(p.scheduledAt, c?.timezone)}</p></div>
              {p.flags.length ? <div><h3 className="mb-2 text-sm font-semibold">Check before you approve</h3><Flags flags={p.flags} /></div> : <p className="text-sm text-zinc-600 dark:text-zinc-400">No claims were marked. Please still read it once.</p>}
              {p.sensitive && <Alert tone={p.humanVerifiedAt ? 'green' : 'amber'} title={p.humanVerifiedAt ? 'A person checked the facts' : 'Needs a fact check'}>{p.humanVerifiedAt ? 'The note is saved in the review history.' : 'You will be asked which source you checked.'}</Alert>}
              {can('content.approve') ? <div className="flex flex-wrap gap-2"><Button loading={busy} onClick={() => act('approve')}><CheckCircle2 className="h-4 w-4" /> Approve</Button><Button variant="secondary" disabled={busy} onClick={() => act('changes')}>Ask for changes</Button><Button variant="ghost" disabled={busy} onClick={() => act('reject')}>Reject</Button></div> : <Alert>Your role can read this but not approve it.</Alert>}
              <button type="button" onClick={() => setEdit(p.id)} className="text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">Open the post with comments and versions</button>
            </div>
          </div>
        </div>
      )}
      <PostEditor id={edit} onClose={() => setEdit(null)} onChanged={list.reload} />
    </div>
  );
}
