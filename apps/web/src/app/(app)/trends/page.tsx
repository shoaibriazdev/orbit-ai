'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EyeOff, ExternalLink, Newspaper, Plus, RefreshCw, Sparkles, TrendingUp, Undo2 } from 'lucide-react';
import { PLATFORMS } from '@aisos/core/content';
import { Alert, Badge, Button, Card, CardHeader, Empty, ErrorText, Field, Input, PageHeader, Select, Skeleton, Switch, Tabs, toast, toastError } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface Feed { id: string; kind: 'news' | 'trends'; name: string; url: string; enabled: boolean; lastFetchedAt: string | null; lastError: string | null; items?: number }
interface Story { id: string; kind: 'news' | 'trends'; sourceName: string; title: string; link: string | null; summary: string | null; publisher: string | null; traffic: string | null; related: { title: string; url: string; source: string | null }[]; publishedAt: string | null; fetchedAt: string; status: 'new' | 'used' | 'dismissed'; postId: string | null }
type Tab = 'trends' | 'news' | 'feeds';

export default function TrendsPage() {
  const { orgId, companyId, company, can } = useSession();
  const base = orgId && companyId ? `/orgs/${orgId}/workspaces/${companyId}` : null;
  const [tab, setTab] = useState<Tab>('trends');
  useEffect(() => { const t = new URLSearchParams(location.search).get('tab'); if (t === 'news' || t === 'feeds') setTab(t); }, []);
  const feeds = useApi<{ feeds: Feed[] }>(base && `${base}/feeds`);
  if (!base || !company) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;
  const mine = (feeds.data?.feeds ?? []).filter((f) => f.enabled);
  return (
    <div>
      <PageHeader title="Trends & News" description={`What people search for and what the news says, from public feeds, for ${company.name}. Turn a story into a draft; a person checks the source before it is published.`} />
      <Tabs value={tab} onChange={(t) => { setTab(t); history.replaceState(null, '', t === 'trends' ? '/trends' : `/trends?tab=${t}`); }} tabs={[{ id: 'trends', label: 'Trending searches' }, { id: 'news', label: 'News' }, { id: 'feeds', label: `Sources${mine.length ? ` (${mine.length})` : ''}` }]} />
      {tab === 'feeds' ? <Sources base={base} orgId={orgId!} feeds={feeds.data?.feeds} reload={feeds.reload} canEdit={can('content.write')} />
        : <Stories key={tab} base={base} orgId={orgId!} kind={tab} hasFeeds={mine.some((f) => f.kind === tab)} loading={!feeds.data} onAddFeed={() => setTab('feeds')} canDraft={can('content.write')} canAi={can('ai.use')} newsPolicy={company.contentPolicy === 'news'} />}
    </div>
  );
}

function Stories({ base, orgId, kind, hasFeeds, loading, onAddFeed, canDraft, canAi, newsPolicy }: { base: string; orgId: string; kind: 'news' | 'trends'; hasFeeds: boolean; loading: boolean; onAddFeed: () => void; canDraft: boolean; canAi: boolean; newsPolicy: boolean }) {
  const [q, setQ] = useState('');
  const [hidden, setHidden] = useState(false);
  const list = useApi<{ stories: Story[] }>(`${base}/stories?kind=${kind}&status=${hidden ? 'dismissed' : 'open'}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  const [platform, setPlatform] = useState('linkedin');
  const [withAi, setWithAi] = useState(canAi);
  const [busy, setBusy] = useState<string | null>(null);
  if (loading) return <Skeleton className="h-64" />;
  if (!hasFeeds) return (
    <Empty icon={kind === 'trends' ? <TrendingUp /> : <Newspaper />} title={kind === 'trends' ? 'No trend source yet' : 'No news feed yet'} action={<Button onClick={onAddFeed}><Plus className="h-4 w-4" /> Add a source</Button>}>
      {kind === 'trends' ? 'Add Google Trends for a country. Orbit reads its public feed every half hour.' : 'Add the RSS feed of a news site or a Google News search. Orbit reads it every half hour.'}
    </Empty>
  );
  const draft = async (s: Story) => {
    setBusy(s.id);
    try {
      const r = await api<{ post: { id: string } }>(`/orgs/${orgId}/stories/${s.id}/draft`, { body: { platform, withAi } });
      toast('Draft saved', 'ok', { label: 'Open it', run: () => { location.href = `/content?post=${r.post.id}`; } });
      await list.reload();
    } catch (e) { toastError(e); } finally { setBusy(null); }
  };
  const hide = async (s: Story, undo = false) => {
    try { await api(`/orgs/${orgId}/stories/${s.id}/dismiss`, { body: { undo } }); await list.reload(); } catch (e) { toastError(e); }
  };
  return (
    <div className="space-y-4">
      {(kind === 'news' || newsPolicy) && <Alert tone="amber" title="Check every story before it goes out">Feeds can be wrong or out of date. Orbit keeps the source link on the draft, and news posts need a person to verify the source before they can be approved.</Alert>}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Search" className="w-56"><Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Word in the story" /></Field>
        <Field label="Draft for" className="w-40"><Select value={platform} onChange={(e) => setPlatform(e.target.value)}>{PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <div className="pb-1.5"><Switch label="Write it with AI" checked={withAi} disabled={!canAi} onChange={setWithAi} /></div>
        <div className="ml-auto pb-1.5"><Switch label="Show hidden" checked={hidden} onChange={setHidden} /></div>
      </div>
      {!list.data ? <Skeleton className="h-64" /> : list.data.stories.length === 0 ? <Empty title={hidden ? 'Nothing hidden' : 'No stories yet'}>{hidden ? 'Stories you hide show here.' : 'New stories appear after the next check, within half an hour.'}</Empty> : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {list.data.stories.map((s) => (
            <li key={s.id}>
              <Card className="flex h-full flex-col p-4">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                  <span>{s.publisher ?? s.sourceName}</span>
                  {s.publishedAt && <span>· {timeAgo(s.publishedAt)}</span>}
                  {s.traffic && <Badge tone="blue">{s.traffic} searches</Badge>}
                  {s.status === 'used' && <Badge tone="green">Draft made</Badge>}
                </div>
                <h3 className="font-medium leading-snug">{s.link ? <a href={s.link} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline">{s.title}</a> : s.title}</h3>
                {s.summary && <p className="mt-1 line-clamp-3 text-sm text-zinc-600 dark:text-zinc-400">{s.summary}</p>}
                {s.related.length > 0 && (
                  <ul className="mt-2 space-y-1 text-sm">{s.related.slice(0, 3).map((r) => <li key={r.url}><a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-start gap-1 text-zinc-700 hover:underline dark:text-zinc-300"><ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" />{r.title}{r.source ? ` (${r.source})` : ''}</a></li>)}</ul>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-3">
                  {s.postId ? <Link href={`/content?post=${s.postId}`}><Button size="sm" variant="secondary">Open the draft</Button></Link>
                    : <Button size="sm" variant={withAi ? 'ai' : 'primary'} loading={busy === s.id} disabled={!canDraft || !!busy} onClick={() => void draft(s)}>{busy !== s.id && <Sparkles className="h-3.5 w-3.5" />} Make a draft</Button>}
                  {s.status === 'dismissed' ? <Button size="sm" variant="ghost" onClick={() => void hide(s, true)}><Undo2 className="h-3.5 w-3.5" /> Show again</Button>
                    : <Button size="sm" variant="ghost" disabled={!canDraft} onClick={() => void hide(s)}><EyeOff className="h-3.5 w-3.5" /> Hide</Button>}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const COUNTRIES = [['PK', 'Pakistan'], ['US', 'United States'], ['GB', 'United Kingdom'], ['AE', 'United Arab Emirates'], ['SA', 'Saudi Arabia'], ['CA', 'Canada'], ['IN', 'India']];

function Sources({ base, orgId, feeds, reload, canEdit }: { base: string; orgId: string; feeds?: Feed[]; reload: () => Promise<unknown>; canEdit: boolean }) {
  const [geo, setGeo] = useState('PK');
  const [url, setUrl] = useState('');
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const add = async (body: Record<string, unknown>, key: string) => {
    setBusy(key); setError(null);
    try { const r = await api<{ added: number }>(`${base}/feeds`, { body }); toast(`Added. ${r.added} stories found.`); setUrl(''); setTopic(''); await reload(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  const act = async (f: Feed, what: 'refresh' | 'toggle') => {
    setBusy(f.id);
    try {
      if (what === 'refresh') { const r = await api<{ added: number; error: string | null }>(`/orgs/${orgId}/feeds/${f.id}/refresh`, { body: {} }); toast(r.error ?? `${r.added} new stories`, r.error ? 'error' : 'ok'); }
      else await api(`/orgs/${orgId}/feeds/${f.id}`, { method: 'PATCH', body: { enabled: !f.enabled } });
      await reload();
    } catch (e) { toastError(e); } finally { setBusy(null); }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[24rem_1fr]">
      <Card>
        <CardHeader title="Add a source" description="Only public feeds. Orbit never scrapes pages or signs in anywhere." />
        <div className="space-y-5 p-5">
          <div className="flex items-end gap-2">
            <Field label="Google Trends for" className="flex-1"><Select value={geo} onChange={(e) => setGeo(e.target.value)}>{COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</Select></Field>
            <Button loading={busy === 'trends'} disabled={!canEdit || !!busy} onClick={() => void add({ kind: 'trends', geo }, 'trends')}>Add</Button>
          </div>
          <div className="flex items-end gap-2">
            <Field label="Google News about" hint="A topic, such as medical billing" className="flex-1"><Input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={80} /></Field>
            <Button loading={busy === 'topic'} disabled={!canEdit || !!busy || topic.trim().length < 2} onClick={() => void add({ kind: 'news', name: `Google News: ${topic.trim()}`, url: `https://news.google.com/rss/search?q=${encodeURIComponent(topic.trim())}&hl=en-US&gl=US&ceid=US:en` }, 'topic')}>Add</Button>
          </div>
          <div className="flex items-end gap-2">
            <Field label="Any RSS or Atom feed" hint="The feed address of a news site or blog" className="flex-1"><Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></Field>
            <Button loading={busy === 'rss'} disabled={!canEdit || !!busy || !url} onClick={() => void add({ kind: 'news', url }, 'rss')}>Add</Button>
          </div>
          <ErrorText error={error} />
        </div>
      </Card>
      <Card>
        <CardHeader title="Sources" description="Checked every half hour. Turn one off to stop it; its stories stay." />
        {!feeds ? <Skeleton className="m-5 h-24" /> : feeds.length === 0 ? <p className="p-5 text-sm text-zinc-600 dark:text-zinc-400">None yet.</p> : (
          <ul className="divide-y divide-zinc-100 dark:divide-ink-800">
            {feeds.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-medium">{f.name}<Badge tone={f.kind === 'trends' ? 'blue' : 'neutral'}>{f.kind === 'trends' ? 'Trends' : 'News'}</Badge>{!f.enabled && <Badge>Off</Badge>}</span>
                  <span className="block truncate text-xs text-zinc-500">{f.lastError ? <span className="text-red-600 dark:text-red-400">{f.lastError}</span> : f.lastFetchedAt ? `Checked ${timeAgo(f.lastFetchedAt)} · ${f.items ?? 0} stories` : 'Not checked yet'}</span>
                </span>
                <Button size="sm" variant="ghost" loading={busy === f.id} disabled={!f.enabled || !!busy} onClick={() => void act(f, 'refresh')}><RefreshCw className="h-3.5 w-3.5" /> Check now</Button>
                <Button size="sm" variant="secondary" disabled={!canEdit || !!busy} onClick={() => void act(f, 'toggle')}>{f.enabled ? 'Turn off' : 'Turn on'}</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
