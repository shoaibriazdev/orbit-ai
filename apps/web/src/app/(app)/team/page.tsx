'use client';

import { useState } from 'react';
import { Copy, UserPlus } from 'lucide-react';
import { ROLE_INFO, ROLES, canAssignRole, isRole, type Role } from '@aisos/core/permissions';
import { Alert, ask, Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Skeleton, toast, toastError } from '@/components/ui';
import { CompanyMark } from '@/components/company-mark';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface Member { user_id: string; role: Role; status: string; workspace_ids: string[] | null; email: string; name: string; totp_enabled: boolean }

function Companies({ value, onChange }: { value: string[] | null; onChange: (v: string[] | null) => void }) {
  const { companies } = useSession();
  return (
    <fieldset>
      <legend className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300">Which companies can this person see?</legend>
      <div className="mt-2 space-y-1">
        <label className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-zinc-50 dark:hover:bg-ink-850"><input type="radio" name="which" checked={value === null} onChange={() => onChange(null)} /> All companies, also new ones</label>
        <label className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-zinc-50 dark:hover:bg-ink-850"><input type="radio" name="which" checked={value !== null} onChange={() => onChange([])} /> Only these</label>
        {value !== null && companies.map((c) => <label key={c.id} className="ml-6 flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-zinc-50 dark:hover:bg-ink-850"><input type="checkbox" checked={value.includes(c.id)} onChange={(e) => onChange(e.target.checked ? [...value, c.id] : value.filter((x) => x !== c.id))} /><CompanyMark company={c} size="xs" />{c.name}</label>)}
      </div>
    </fieldset>
  );
}

function MemberDialog({ member, myRole, onClose, onDone }: { member: Member | null; myRole: Role; onClose: () => void; onDone: (password: string | null) => void }) {
  const { orgId } = useSession();
  const [f, setF] = useState({ email: member?.email ?? '', name: member?.name ?? '', role: member?.role ?? ('editor' as Role), workspaceIds: member ? member.workspace_ids : null as string[] | null });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    if (f.workspaceIds?.length === 0) return setError('Choose at least one company.');
    setBusy(true);
    try {
      const body = { role: f.role, workspaceIds: f.role === 'owner' ? null : f.workspaceIds };
      const r = member ? await api(`/orgs/${orgId}/members/${member.user_id}`, { method: 'PATCH', body }) : await api<{ tempPassword: string | null }>(`/orgs/${orgId}/members`, { body: { ...body, email: f.email, name: f.name } });
      onDone((r as any).tempPassword ?? null);
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={member ? member.name : 'Add a person'}>
      <form onSubmit={save} className="space-y-4">
        {!member && <div className="grid gap-4 sm:grid-cols-2"><Field label="Name"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Email"><Input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field></div>}
        <Field label="Role" hint={ROLE_INFO[f.role].summary}><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role, workspaceIds: e.target.value === 'client' && f.workspaceIds === null ? [] : f.workspaceIds })}>{ROLES.filter((r) => canAssignRole(myRole, r)).map((r) => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}</Select></Field>
        {f.role !== 'owner' && <Companies value={f.workspaceIds} onChange={(workspaceIds) => setF({ ...f, workspaceIds })} />}
        <div className="flex items-center justify-end gap-3"><ErrorText error={error} /><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>{member ? 'Save' : 'Add person'}</Button></div>
      </form>
    </Modal>
  );
}

export default function TeamPage() {
  const { orgId, me, org, companies, can } = useSession();
  const list = useApi<{ members: Member[] }>(orgId ? `/orgs/${orgId}/members` : null);
  const [dialog, setDialog] = useState<Member | 'new' | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const admin = can('org.members.manage');
  const myRole = isRole(org?.role) ? org!.role as Role : 'analyst';
  const setStatus = async (m: Member, status: 'active' | 'removed') => {
    if (status === 'removed' && (await ask({ title: `Remove ${m.name}?`, confirm: 'Remove', danger: true, body: <p>They lose access now. Their work stays, and you can add them back later.</p> })) === null) return;
    try { await api(`/orgs/${orgId}/members/${m.user_id}`, { method: 'PATCH', body: { status } }); await list.reload(); } catch (e) { toastError(e); }
  };
  return (
    <div>
      <PageHeader title="Team" description="Each person sees only the companies and tools they need." actions={admin && <Button onClick={() => setDialog('new')}><UserPlus className="h-4 w-4" /> Add person</Button>} />
      {list.error && <Alert tone="red">{list.error}</Alert>}
      {!list.data && !list.error && <Skeleton className="h-48" />}
      {list.data && (
        <Card><ul className="divide-y divide-zinc-100 dark:divide-ink-800">
          {list.data.members.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3.5 text-sm">
              <div className="min-w-52 flex-1"><p className="font-medium">{m.name}{m.user_id === me?.user.id && <span className="font-normal text-zinc-500"> (you)</span>}</p><p className="text-[13px] text-zinc-500 dark:text-zinc-400">{m.email}</p></div>
              <span className="w-40">{ROLE_INFO[m.role]?.label ?? m.role}</span>
              <span className="flex w-44 items-center gap-1.5 text-[13px] text-zinc-600 dark:text-zinc-400">{m.workspace_ids ? m.workspace_ids.map((id) => { const c = companies.find((x) => x.id === id); return c && <span key={id} title={c.name}><CompanyMark company={c} size="xs" /></span>; }) : 'All companies'}</span>
              {m.status === 'removed' ? <Badge tone="red">Removed</Badge> : <Badge tone={m.totp_enabled ? 'green' : 'neutral'}>{m.totp_enabled ? 'Two-factor on' : 'Two-factor off'}</Badge>}
              {admin && m.user_id !== me?.user.id && canAssignRole(myRole, m.role) && <div className="flex gap-1">{m.status !== 'removed' && <Button size="sm" variant="ghost" onClick={() => setDialog(m)}>Change access</Button>}<Button size="sm" variant="ghost" onClick={() => setStatus(m, m.status === 'removed' ? 'active' : 'removed')}>{m.status === 'removed' ? 'Add back' : 'Remove'}</Button></div>}
            </li>
          ))}
        </ul></Card>
      )}
      <details className="mt-6"><summary className="text-sm font-medium">What each role can do</summary><dl className="mt-3 grid gap-x-8 gap-y-3 text-sm md:grid-cols-2">{ROLES.map((r) => <div key={r}><dt className="font-medium">{ROLE_INFO[r].label}</dt><dd className="text-zinc-600 dark:text-zinc-400">{ROLE_INFO[r].summary}</dd></div>)}</dl></details>
      {dialog && <MemberDialog member={dialog === 'new' ? null : dialog} myRole={myRole} onClose={() => setDialog(null)} onDone={(p) => { if (p) setPassword(p); else toast(dialog === 'new' ? 'Person added' : 'Access changed'); setDialog(null); void list.reload(); }} />}
      <Modal open={!!password} onClose={() => setPassword(null)} title="One-time password" size="sm" footer={<Button onClick={() => setPassword(null)}>I have copied it</Button>}>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">Orbit does not send email yet. Give this password to the person privately. It is not shown again.</p>
        <div className="mt-3 flex items-center gap-2"><code className="flex-1 break-all rounded-lg bg-zinc-100 px-3 py-2 text-sm dark:bg-ink-800">{password}</code><Button variant="secondary" onClick={() => navigator.clipboard.writeText(password!).then(() => toast('Copied'))}><Copy className="h-4 w-4" /> Copy</Button></div>
      </Modal>
    </div>
  );
}
