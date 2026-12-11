'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Building2, Globe, Plus } from 'lucide-react';
import { Badge, Button, Card, Empty, ErrorText, Field, Input, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { usePermissions } from '@/lib/hooks';
import { useSession } from '@/lib/session';

export default function CompaniesPage() {
  const { orgId, companies, reloadCompanies, setCompanyId } = useSession();
  const perms = usePermissions();
  const [show, setShow] = useState(false);
  const [form, setForm] = useState({ name: '', industry: '', website: '', country: '', timezone: 'Asia/Karachi', defaultLanguage: 'en' });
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
        title="Companies"
        description="Each company has its own brand profile, knowledge base, media library, social accounts and automation rules."
        actions={perms.has('workspace.create') && <Button onClick={() => setShow((s) => !s)}><Plus className="h-4 w-4" /> New company</Button>}
      />

      {show && (
        <Card className="mb-6 p-5">
          <form onSubmit={create} className="grid gap-4 md:grid-cols-3">
            <Field label="Company name"><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Industry"><Input value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} placeholder="e.g. Phone repair" /></Field>
            <Field label="Website"><Input type="url" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://" /></Field>
            <Field label="Country"><Input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} placeholder="e.g. US" /></Field>
            <Field label="Timezone"><Input value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} /></Field>
            <Field label="Default language"><Input value={form.defaultLanguage} onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value })} /></Field>
            <div className="flex items-center gap-3 md:col-span-3">
              <Button type="submit" loading={busy}>Create company</Button>
              <Button type="button" variant="ghost" onClick={() => setShow(false)}>Cancel</Button>
              <ErrorText error={error} />
            </div>
          </form>
        </Card>
      )}

      {companies.length === 0 ? (
        <Empty icon={<Building2 className="h-8 w-8" />} title="No companies yet">Create your first company to add its brand profile and knowledge base.</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {companies.map((c) => (
            <Link key={c.id} href={`/companies/${c.id}`} onClick={() => setCompanyId(c.id)}>
              <Card className="h-full p-5 transition hover:-translate-y-0.5 hover:border-brand-300/70 hover:shadow-md dark:hover:border-brand-500/40">
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-100 to-sky-100 text-sm font-semibold text-brand-700 dark:from-brand-500/20 dark:to-sky-500/10 dark:text-brand-200">
                    {c.name.slice(0, 2).toUpperCase()}
                  </div>
                  <Badge tone={c.operatingMode === 'autonomous' ? 'brand' : c.operatingMode === 'assisted' ? 'blue' : 'neutral'}>{c.operatingMode}</Badge>
                </div>
                <p className="mt-4 font-semibold">{c.name}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{[c.industry, c.country].filter(Boolean).join(' · ') || 'No details yet'}</p>
                {c.website && (
                  <p className="mt-3 flex items-center gap-1.5 truncate text-xs text-zinc-500"><Globe className="h-3.5 w-3.5" />{c.website.replace(/^https?:\/\//, '')}</p>
                )}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
