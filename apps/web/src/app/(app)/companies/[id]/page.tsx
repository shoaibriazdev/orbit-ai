'use client';

import { use, useEffect, useState } from 'react';
import { Archive, BadgeCheck, Plus, ShieldAlert } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, Empty, ErrorText, Field, Input, PageHeader, Select, Tabs, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi, usePermissions } from '@/lib/hooks';
import { useSession, type Company } from '@/lib/session';

interface Brand {
  tagline: string | null; description: string | null; voice: string | null; audience: string | null;
  colors: { name: string; hex: string }[]; fonts: string[]; languages: string[]; doSay: string[]; dontSay: string[];
}
interface KbItem { id: string; kind: string; title: string; content: string; sourceUrl: string | null; verified: boolean; verifiedByName: string | null; verifiedAt: string | null; status: string }

const KINDS = ['fact', 'service', 'product', 'price', 'faq', 'policy', 'location', 'contact', 'other'];
const lines = (v: string) => v.split('\n').map((s) => s.trim()).filter(Boolean);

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
        body: { name: f.name, industry: f.industry || null, website: f.website || null, country: f.country || null, timezone: f.timezone, defaultLanguage: f.defaultLanguage, operatingMode: f.operatingMode },
      });
      setMsg('Saved'); onSaved();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const archive = async () => {
    if (!confirm('Archive this company? It will be hidden but nothing is deleted.')) return;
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
        <Field label="Default language"><Input disabled={!canEdit} value={f.defaultLanguage} onChange={(e) => setF({ ...f, defaultLanguage: e.target.value })} /></Field>
        <Field label="Operating mode" hint="Autonomous actions are enforced by policy + emergency stop. Agents that act on this arrive in M13.">
          <Select disabled={!canEdit} value={f.operatingMode} onChange={(e) => setF({ ...f, operatingMode: e.target.value as Company['operatingMode'] })}>
            <option value="manual">Manual — nothing happens without a person</option>
            <option value="assisted">AI-assisted — AI drafts, people approve</option>
            <option value="autonomous" disabled={!perms.has('autopilot.control')}>Autonomous — within rules and limits</option>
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

function BrandTab({ orgId, companyId, brand, onSaved }: { orgId: string; companyId: string; brand: Brand | null; onSaved: () => void }) {
  const perms = usePermissions();
  const init = () => ({
    tagline: brand?.tagline ?? '', description: brand?.description ?? '', voice: brand?.voice ?? '', audience: brand?.audience ?? '',
    colors: (brand?.colors ?? []).map((c) => `${c.name}: ${c.hex}`).join('\n'), fonts: (brand?.fonts ?? []).join('\n'),
    languages: (brand?.languages ?? []).join(', '), doSay: (brand?.doSay ?? []).join('\n'), dontSay: (brand?.dontSay ?? []).join('\n'),
  });
  const [f, setF] = useState(init);
  useEffect(() => setF(init()), [brand]); // eslint-disable-line react-hooks/exhaustive-deps
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setError(null); setMsg(null);
    try {
      const colors = lines(f.colors).map((l) => {
        const [name, hex] = l.includes(':') ? l.split(':').map((s) => s.trim()) : ['Color', l];
        return { name, hex };
      });
      await api(`/orgs/${orgId}/workspaces/${companyId}/brand`, {
        method: 'PUT',
        body: {
          tagline: f.tagline || null, description: f.description || null, voice: f.voice || null, audience: f.audience || null, colors,
          fonts: lines(f.fonts), languages: f.languages.split(',').map((s) => s.trim()).filter(Boolean), doSay: lines(f.doSay), dontSay: lines(f.dontSay),
        },
      });
      setMsg('Brand saved'); onSaved();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const can = perms.has('brand.update');
  const t = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Card>
      <CardHeader title="Brand DNA" description="Used by every AI feature to write in this company's voice." />
      <div className="grid gap-4 p-5 md:grid-cols-2">
        <Field label="Tagline"><Input disabled={!can} value={f.tagline} onChange={t('tagline')} /></Field>
        <Field label="Languages" hint="Comma separated, e.g. en, ur, roman-ur"><Input disabled={!can} value={f.languages} onChange={t('languages')} /></Field>
        <Field label="What the company does" className="md:col-span-2"><Textarea disabled={!can} value={f.description} onChange={t('description')} /></Field>
        <Field label="Voice and tone"><Textarea disabled={!can} value={f.voice} onChange={t('voice')} placeholder="e.g. Friendly, simple English, no jargon" /></Field>
        <Field label="Target audience"><Textarea disabled={!can} value={f.audience} onChange={t('audience')} /></Field>
        <Field label="Brand colors" hint='One per line: "Primary: #4169E1"'>
          <Textarea disabled={!can} value={f.colors} onChange={t('colors')} />
          {brand?.colors?.length ? (
            <div className="mt-2 flex gap-2">{brand.colors.map((c) => <span key={c.hex + c.name} title={`${c.name} ${c.hex}`} className="h-6 w-6 rounded-md ring-1 ring-black/10" style={{ background: c.hex }} />)}</div>
          ) : null}
        </Field>
        <Field label="Fonts" hint="One per line"><Textarea disabled={!can} value={f.fonts} onChange={t('fonts')} /></Field>
        <Field label="Always say / do" hint="One rule per line"><Textarea disabled={!can} value={f.doSay} onChange={t('doSay')} /></Field>
        <Field label="Never say" hint="Banned claims and words, one per line"><Textarea disabled={!can} value={f.dontSay} onChange={t('dontSay')} /></Field>
      </div>
      {can && (
        <div className="flex items-center gap-3 border-t border-zinc-100 px-5 py-4 dark:border-ink-800">
          <Button onClick={save} loading={busy}>Save brand</Button>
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
    catch (err) { alert((err as Error).message); }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-3 lg:col-span-3">
        <div className="flex items-center gap-3">
          <Select className="w-48" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All types</option>
            {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </Select>
          <span className="text-xs text-zinc-500">{kb.data?.items.length ?? 0} items · AI uses only verified items as facts</span>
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
  const { orgId, reloadCompanies } = useSession();
  const [tab, setTab] = useState<'profile' | 'brand' | 'knowledge'>('profile');
  const ws = useApi<{ workspace: Company; brand: Brand | null }>(orgId ? `/orgs/${orgId}/workspaces/${id}` : null);
  if (ws.error) return <Alert tone="red" title="Could not load company">{ws.error}</Alert>;
  if (!ws.data || !orgId) return <p className="text-sm text-zinc-500">Loading…</p>;
  const refresh = () => { void ws.reload(); void reloadCompanies(); };
  return (
    <div>
      <PageHeader title={ws.data.workspace.name} description={[ws.data.workspace.industry, ws.data.workspace.website].filter(Boolean).join(' · ') || undefined} />
      {ws.data.workspace.status === 'archived' && <div className="mb-4"><Alert tone="amber" title="This company is archived" /></div>}
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'profile', label: 'Profile' }, { id: 'brand', label: 'Brand DNA' }, { id: 'knowledge', label: 'Knowledge base' }]} />
      {tab === 'profile' && <ProfileTab orgId={orgId} company={ws.data.workspace} onSaved={refresh} />}
      {tab === 'brand' && <BrandTab orgId={orgId} companyId={id} brand={ws.data.brand} onSaved={refresh} />}
      {tab === 'knowledge' && <KnowledgeTab orgId={orgId} companyId={id} />}
    </div>
  );
}
