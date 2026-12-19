'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { CompanyMark } from '@/components/company-mark';
import { Archive, BadgeCheck, Plus, ShieldAlert } from 'lucide-react';
import { Alert, ask, Badge, Button, Card, CardHeader, Empty, ErrorText, Field, Input, PageHeader, Select, Skeleton, Tabs, Textarea, toastError } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi, usePermissions } from '@/lib/hooks';
import { useSession, type Company } from '@/lib/session';

interface KbItem { id: string; kind: string; title: string; content: string; sourceUrl: string | null; verified: boolean; verifiedByName: string | null; verifiedAt: string | null; status: string }

const KINDS = ['fact', 'service', 'product', 'price', 'faq', 'policy', 'location', 'contact', 'other'];

function ProfileTab({ orgId, company, onSaved }: { orgId: string; company: Company; onSaved: () => void }) {
  const perms = usePermissions();
  const [f, setF] = useState({ ...company, industry: company.industry ?? '', website: company.website ?? '', country: company.country ?? '' });
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setF({ ...company, industry: company.industry ?? '', website: company.website ?? '', country: company.country ?? '' }), [company]);
  const save = async () => {
    setBusy(true); setError(null); setMsg(null);
    try {
      await api(`/orgs/${orgId}/workspaces/${company.id}`, {
        method: 'PATCH',
        body: { name: f.name, industry: f.industry || null, website: f.website || null, country: f.country || null, timezone: f.timezone, defaultLanguage: f.defaultLanguage, operatingMode: f.operatingMode, contentPolicy: f.contentPolicy },
      });
      setMsg('Saved'); onSaved();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const archive = async () => {
    if ((await ask({ title: `Archive ${company.name}?`, confirm: 'Archive', body: <p>It is hidden from the lists. Nothing is deleted.</p> })) === null) return;
    await api(`/orgs/${orgId}/workspaces/${company.id}`, { method: 'PATCH', body: { status: 'archived' } });
    onSaved();
  };
  const canEdit = perms.has('workspace.update');
  return (
    <Card>
      <CardHeader title="Company profile" />
      <div className="grid gap-4 p-5 md:grid-cols-2">
        <Field label="Name"><Input disabled={!canEdit} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Industry"><Input disabled={!canEdit} value={f.industry} onChange={(e) => setF({ ...f, industry: e.target.value })} /></Field>
        <Field label="Website"><Input disabled={!canEdit} type="url" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></Field>
        <Field label="Country"><Input disabled={!canEdit} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} /></Field>
        <Field label="Timezone"><Input disabled={!canEdit} value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })} /></Field>
        <Field label="Main language"><Select disabled={!canEdit} value={f.defaultLanguage} onChange={(e) => setF({ ...f, defaultLanguage: e.target.value })}><option value="en">English</option><option value="ur">Urdu</option><option value="Roman Urdu">Roman Urdu</option>{!['en', 'ur', 'Roman Urdu'].includes(f.defaultLanguage) && <option>{f.defaultLanguage}</option>}</Select></Field>
        <Field label="Content rules" hint="Healthcare blocks medical advice. News needs a source check before approval."><Select disabled={!canEdit} value={f.contentPolicy} onChange={(e) => setF({ ...f, contentPolicy: e.target.value as Company['contentPolicy'] })}><option value="general">General</option><option value="healthcare">Healthcare</option><option value="news">News</option></Select></Field>
        <Field label="Operating mode" hint="Saved for later. Today every post needs a person, whatever you choose.">
          <Select disabled={!canEdit} value={f.operatingMode} onChange={(e) => setF({ ...f, operatingMode: e.target.value as Company['operatingMode'] })}>
            <option value="manual">Manual: nothing happens without a person</option>
            <option value="assisted">Assisted: AI drafts, people approve</option>
            <option value="autonomous" disabled={!perms.has('autopilot.control')}>Autonomous: within rules and limits</option>
          </Select>
        </Field>
      </div>
      {canEdit && (
        <div className="flex items-center gap-3 border-t border-zinc-100 px-5 py-4 dark:border-ink-800">
          <Button onClick={save} loading={busy}>Save</Button>
          <Button variant="ghost" onClick={archive}><Archive className="h-4 w-4" /> Archive</Button>
          {msg && <span className="text-sm text-emerald-600">{msg}</span>}
          <ErrorText error={error} />
        </div>
      )}
    </Card>
  );
}

function KnowledgeTab({ orgId, companyId }: { orgId: string; companyId: string }) {
  const perms = usePermissions();
  const [kind, setKind] = useState('');
  const kb = useApi<{ items: KbItem[] }>(`/orgs/${orgId}/workspaces/${companyId}/kb${kind ? `?kind=${kind}` : ''}`);
  const [form, setForm] = useState({ kind: 'service', title: '', content: '', sourceUrl: '', verified: false });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api(`/orgs/${orgId}/workspaces/${companyId}/kb`, { body: { ...form, sourceUrl: form.sourceUrl || null } });
      setForm({ ...form, title: '', content: '', sourceUrl: '', verified: false });
      await kb.reload();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  const patch = async (id: string, body: Record<string, unknown>) => {
    try { await api(`/orgs/${orgId}/workspaces/${companyId}/kb/${id}`, { method: 'PATCH', body }); await kb.reload(); }
    catch (err) { toastError(err); }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-3 lg:col-span-3">
        <div className="flex items-center gap-3">
          <Select className="w-48" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All types</option>
            {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </Select>
          <span className="text-xs text-zinc-500">{kb.data?.items.length ?? 0} items. The AI uses only verified items as facts.</span>
        </div>
        {kb.data?.items.length === 0 && <Empty title="No knowledge yet">Add services, prices, FAQs and policies. Mark them verified once checked.</Empty>}
        {kb.data?.items.map((i) => (
          <Card key={i.id} className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Badge>{i.kind}</Badge>
                  {i.verified ? <Badge tone="green"><BadgeCheck className="h-3 w-3" /> Verified{i.verifiedByName ? ` by ${i.verifiedByName}` : ''}</Badge> : <Badge tone="amber"><ShieldAlert className="h-3 w-3" /> Unverified</Badge>}
                </div>
                <p className="mt-2 font-medium">{i.title}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-600 dark:text-zinc-300">{i.content}</p>
                {i.sourceUrl && <a href={i.sourceUrl} target="_blank" rel="noreferrer noopener" className="mt-1 block truncate text-xs text-brand-600">{i.sourceUrl}</a>}
              </div>
              <div className="flex shrink-0 flex-col gap-1">
                {perms.has('kb.verify') && <Button size="sm" variant="secondary" onClick={() => patch(i.id, { verified: !i.verified })}>{i.verified ? 'Unverify' : 'Verify'}</Button>}
                {perms.has('kb.write') && <Button size="sm" variant="ghost" onClick={() => patch(i.id, { status: 'archived' })}>Archive</Button>}
              </div>
            </div>
          </Card>
        ))}
      </div>
      {perms.has('kb.write') && (
        <Card className="h-fit lg:col-span-2">
          <CardHeader title="Add knowledge" description="Facts the AI is allowed to rely on." />
          <form onSubmit={add} className="space-y-3 p-5">
            <Field label="Type">
              <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{KINDS.map((k) => <option key={k}>{k}</option>)}</Select>
            </Field>
            <Field label="Title"><Input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
            <Field label="Content"><Textarea required value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} /></Field>
            <Field label="Source URL (optional)"><Input type="url" value={form.sourceUrl} onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })} /></Field>
            {perms.has('kb.verify') && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.verified} onChange={(e) => setForm({ ...form, verified: e.target.checked })} /> I have checked this is correct</label>
            )}
            <ErrorText error={error} />
            <Button type="submit" loading={busy}><Plus className="h-4 w-4" /> Add</Button>
          </form>
        </Card>
      )}
    </div>
  );
}

export default function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { orgId, reloadCompanies, companies, setCompanyId } = useSession();
  const [tab, setTab] = useState<'profile' | 'knowledge'>('profile');
  useEffect(() => { if (new URLSearchParams(location.search).get('tab') === 'knowledge') setTab('knowledge'); }, []);
  const ws = useApi<{ workspace: Company }>(orgId ? `/orgs/${orgId}/workspaces/${id}` : null);
  if (ws.error) return <Alert tone="red" title="Could not load company">{ws.error}</Alert>;
  if (!ws.data || !orgId) return <Skeleton className="h-96" />;
  const refresh = () => { void ws.reload(); void reloadCompanies(); };
  return (
    <div>
      <PageHeader title={<span className="flex items-center gap-3"><CompanyMark company={companies.find((c) => c.id === id) ?? ws.data.workspace} size="md" />{ws.data.workspace.name}</span>} description={ws.data.workspace.industry ?? undefined} actions={<Link href="/brand" onClick={() => setCompanyId(id)}><Button variant="secondary">Brand Kit</Button></Link>} />
      {ws.data.workspace.status === 'archived' && <div className="mb-4"><Alert tone="amber" title="This company is archived" /></div>}
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'profile', label: 'Profile' }, { id: 'knowledge', label: 'Knowledge' }]} />
      {tab === 'profile' && <ProfileTab orgId={orgId} company={ws.data.workspace} onSaved={refresh} />}
      {tab === 'knowledge' && <KnowledgeTab orgId={orgId} companyId={id} />}
    </div>
  );
}
