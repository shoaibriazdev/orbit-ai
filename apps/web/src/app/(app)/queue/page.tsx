'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ClipboardCopy, Download, Send } from 'lucide-react';
import { composeCaption } from '@aisos/core/content';
import { CompanyMark } from '@/components/company-mark';
import { PostStatusBadge, PostThumb, type Post } from '@/components/post-bits';
import { movePost, PostEditor } from '@/components/post-editor';
import { Alert, ask, Button, Card, Empty, PageHeader, Segmented, Skeleton, toast } from '@/components/ui';
import { platformName, when } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useScope } from '@/lib/scope';
import { useSession } from '@/lib/session';

export default function QueuePage() {
  const { orgId, companyId, companies, can } = useSession();
  const { scope, setScope, query } = useScope();
  const q = useApi<{ posts: Post[] }>(orgId && companyId ? `/orgs/${orgId}/posts?status=scheduled,publishing,failed,approved&order=scheduled&${query}` : null);
  const done = useApi<{ posts: Post[] }>(orgId && companyId ? `/orgs/${orgId}/posts?status=published&limit=20&${query}` : null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { setOpen(new URLSearchParams(location.search).get('post')); const t = setInterval(() => void q.reload(), 60_000); return () => clearInterval(t); }, [q.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  const reload = async () => { await Promise.all([q.reload(), done.reload()]); };
  const posts = q.data?.posts ?? [];
  const now = Date.now();
  const due = posts.filter((p) => p.status === 'failed' || (p.status === 'scheduled' && Date.parse(p.scheduledAt!) <= now));
  const next = posts.filter((p) => p.status === 'scheduled' && Date.parse(p.scheduledAt!) > now);
  const ready = posts.filter((p) => p.status === 'approved');
  const published = async (p: Post) => {
    const url = await ask({ title: 'Did you publish it?', confirm: 'Mark as published', body: <p>Orbit did not post this for you. Publish it on {platformName(p.platform)} first, then confirm here.</p>, input: { label: 'Link to the post (optional)', placeholder: 'https://' } });
    if (url !== null && (await movePost(orgId!, p, 'published', { publishedUrl: url }))) { toast('Marked as published'); await reload(); }
  };
  const Row = ({ p, act }: { p: Post; act?: boolean }) => {
    const c = companies.find((x) => x.id === p.workspaceId);
    return (
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <button type="button" onClick={() => setOpen(p.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><PostThumb post={p} className="h-12 w-12 rounded-md" /><span className="min-w-0"><span dir="auto" className="block truncate text-sm font-medium hover:underline">{p.title}</span><span className="text-[13px] text-zinc-500 dark:text-zinc-400">{platformName(p.platform)}, {when(p.publishedAt ?? p.scheduledAt, c?.timezone)}</span></span></button>
        {scope === 'all' && c && <CompanyMark company={c} size="sm" />}
        {act && can('content.schedule') ? <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(composeCaption(p)).then(() => toast('Text copied'))}><ClipboardCopy className="h-4 w-4" /> Copy text</Button>
          {p.media.length > 0 && <Button size="sm" variant="secondary" onClick={() => p.media.forEach((m, i) => setTimeout(() => { const a = document.createElement('a'); a.href = m.thumbUrl.replace(/&w=\d+/, ''); a.download = `${i + 1}`; a.click(); }, i * 400))}><Download className="h-4 w-4" /> Pictures</Button>}
          <Button size="sm" onClick={() => published(p)}>I published it</Button>
        </div> : <PostStatusBadge status={p.status} />}
      </div>
    );
  };
  const Group = ({ title, hint, items, act }: { title: string; hint?: string; items: Post[]; act?: boolean }) => items.length ? <section className="mb-8"><h2 className="text-base font-semibold">{title}</h2>{hint && <p className="mt-0.5 text-[13px] text-zinc-600 dark:text-zinc-400">{hint}</p>}<Card className="mt-3 divide-y divide-zinc-100 dark:divide-ink-800">{items.map((p) => <Row key={p.id} p={p} act={act} />)}</Card></section> : null;
  return (
    <div>
      <PageHeader title="Publishing Queue" description="What to publish now and what comes next." actions={<Segmented label="Companies" value={scope} onChange={setScope} options={[{ id: 'one', label: 'This company' }, { id: 'all', label: 'All' }]} />} />
      <div className="mb-6"><Alert title="You publish by hand for now">Orbit reminds you when a post is due and gives you the text and pictures. It never posts by itself. Automatic publishing needs each platform to approve your own app first.</Alert></div>
      {q.error && <Alert tone="red">{q.error}</Alert>}
      {!q.data && !q.error && <Skeleton className="h-60" />}
      <Group title="Publish now" hint="Their time has come." items={due} act />
      <Group title="Coming up" items={next} />
      <Group title="Approved, without a time" hint="Open a post to choose when it goes out." items={ready} />
      {q.data && !posts.length && <Empty icon={<Send />} title="The queue is empty" action={<Link href="/approvals"><Button variant="secondary">Approval Center</Button></Link>}>Approved posts with a date are listed here.</Empty>}
      <Group title="Published" items={done.data?.posts ?? []} />
      <PostEditor id={open} onClose={() => setOpen(null)} onChanged={reload} />
    </div>
  );
}
