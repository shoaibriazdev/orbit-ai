'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Building2, Plus } from 'lucide-react';
import { CompanyMark } from '@/components/company-mark';
import { Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/hooks';
import { useSession } from '@/lib/session';

export default function CompaniesPage() {
  const { orgId, companies, reloadCompanies, setCompanyId } = useSession();
  const perms = usePermissions();
  const [show, setShow] = useState(false);
  const [form, setForm] = useState({ name: '', industry: '', website: '', country: '', timezone: 'Asia/Karachi', defaultLanguage: 'en', contentPolicy: 'general' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ workspace: { id: string } }>(`/orgs/${orgId}/workspaces`, {
        body: { ...form, industry: form.industry || null, website: form.website || null, country: form.country || null },
      });
      await reloadCompanies();
      setCompanyId(r.workspace.id);
      setShow(false);
      setForm({ ...form, name: '', industry: '', website: '', country: '' });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Company Workspaces"
        description="Each company keeps its own brand, knowledge, files, posts and accounts. Nothing is shared between them."
        actions={perms.has('workspace.create') && <Button onClick={() => setShow((s) => !s)}><Plus className="h-4 w-4" /> New company</Button>}
      />

      <Modal open={show} onClose={() => setShow(false)} title="New company">
        <form onSubmit={create} className="grid gap-4 sm:grid-cols-2">
          <Field label="Company name" className="sm:col-span-2"><Input required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Industry"><Input value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} placeholder="For example: phone repair" /></Field>
          <Field label="Website"><Input type="url" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://" /></Field>
          <Field label="Country"><Input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></Field>
          <Field label="Time zone"><Select value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>{Intl.supportedValuesOf('timeZone').map((z) => <option key={z}>{z}</option>)}</Select></Field>
          <Field label="Main language"><Select value={form.defaultLanguage} onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value })}><option value="en">English</option><option value="ur">Urdu</option><option value="Roman Urdu">Roman Urdu</option></Select></Field>
          <Field label="Content rules"><Select value={form.contentPolicy} onChange={(e) => setForm({ ...form, contentPolicy: e.target.value })}><option value="general">General</option><option value="healthcare">Healthcare</option><option value="news">News</option></Select></Field>
          <div className="flex items-center gap-3 sm:col-span-2"><Button type="submit" loading={busy}>Create company</Button><ErrorText error={error} /></div>
        </form>
      </Modal>

      {companies.length === 0 ? (
        <Empty icon={<Building2 className="h-8 w-8" />} title="No companies yet">Create your first company to add its brand profile and knowledge base.</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {companies.map((c) => (
            <Link key={c.id} href={`/companies/${c.id}`} onClick={() => setCompanyId(c.id)}>
              <Card className="flex h-full items-start gap-4 p-5 transition hover:border-brand-400 dark:hover:border-brand-500">
                <CompanyMark company={c} size="lg" />
                <span className="min-w-0"><span className="block font-semibold">{c.name}</span><span className="block text-[13px] text-zinc-600 dark:text-zinc-400">{[c.industry, c.country].filter(Boolean).join(', ') || 'No details yet'}</span>{c.website && <span className="mt-1.5 block truncate text-[13px] text-zinc-500">{c.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>}</span>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
