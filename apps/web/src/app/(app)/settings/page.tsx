'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { ClaudeConnect } from '@/components/claude-connect';
import { SystemPanel } from '@/components/system-panel';
import { Alert, Badge, Button, Card, CardHeader, ErrorText, Field, Input, PageHeader, Tabs, ask, toastError } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

type Tab = 'security' | 'claude' | 'system';

function SecurityTab() {
  const { me, reloadMe, reloadCompanies } = useSession();
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const sessions = useApi<{ sessions: any[] }>('/auth/sessions');

  const start = async () => { setError(null); try { setSetup(await api('/auth/2fa/setup', { body: {} })); } catch (e) { setError((e as Error).message); } };
  const enable = async () => {
    setError(null);
    try { await api('/auth/2fa/enable', { body: { code } }); setSetup(null); setCode(''); await reloadMe(); await reloadCompanies(); } catch (e) { setError((e as Error).message); }
  };
  const disable = async () => {
    const c = await ask({ title: 'Turn off two-step sign-in?', confirm: 'Turn off', danger: true, body: <p>Your account will then be protected by the password only.</p>, input: { label: 'Current 6-digit code', required: true } });
    if (!c) return;
    try { await api('/auth/2fa/disable', { body: { code: c } }); await reloadMe(); } catch (e) { toastError(e); }
  };
  const changePw = async (e: React.FormEvent) => {
    e.preventDefault(); setPwMsg(null);
    try { await api('/auth/password', { body: pw }); setPwMsg('Password changed. Other sessions were signed out.'); setPw({ currentPassword: '', newPassword: '' }); }
    catch (err) { setPwMsg((err as Error).message); }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Two-factor authentication" description={me?.requireAdmin2fa ? "Required for owners and admins." : "Optional. Turn on to require a code when you sign in."} />
        <div className="space-y-4 p-5">
          {me?.user.totpEnabled ? (
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm text-emerald-600"><ShieldCheck className="h-4 w-4" /> Enabled</span>
              <Button size="sm" variant="ghost" onClick={disable}>Turn off</Button>
            </div>
          ) : setup ? (
            <>
              <p className="text-sm">Add this key to Google Authenticator, Microsoft Authenticator, Authy or 1Password (choose “enter a setup key”):</p>
              <code className="block break-all rounded-lg bg-zinc-100 p-3 text-sm tracking-wider dark:bg-ink-800">{setup.secret}</code>
              <p className="break-all text-xs text-zinc-500">Or open this link on your phone: {setup.otpauthUrl}</p>
              <Field label="6-digit code from the app"><Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
              <Button onClick={enable} disabled={code.length !== 6}>Turn on 2FA</Button>
            </>
          ) : (
            <Button onClick={start}>Set up 2FA</Button>
          )}
          <ErrorText error={error} />
        </div>
      </Card>
      <Card>
        <CardHeader title="Change password" />
        <form onSubmit={changePw} className="space-y-3 p-5">
          <Field label="Current password"><Input type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></Field>
          <Field label="New password"><Input type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field>
          <Button type="submit">Change password</Button>
          {pwMsg && <p className="text-sm">{pwMsg}</p>}
        </form>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title="Active sessions" action={<Button size="sm" variant="secondary" onClick={async () => { await api('/auth/sessions/revoke-others', { body: {} }); await sessions.reload(); }}>Sign out other sessions</Button>} />
        <div className="divide-y divide-zinc-100 dark:divide-ink-800">
          {sessions.data?.sessions.map((s) => (
            <div key={s.id} className="flex items-center gap-3 px-5 py-3 text-sm">
              <span className="min-w-0 flex-1 truncate text-zinc-600 dark:text-zinc-300">{s.user_agent || 'Unknown device'}</span>
              <span className="text-xs text-zinc-500">{s.ip}</span>
              <span className="text-xs text-zinc-500">active {timeAgo(s.last_seen_at)}</span>
              {s.current && <Badge tone="brand">This device</Badge>}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  const { can } = useSession();
  const [tab, setTab] = useState<Tab>('security');
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t === 'system' || t === 'claude') setTab(t);
  }, []);
  return (
    <div>
      <PageHeader title="Settings" description="Your sign-in, the Claude connection, system health and the emergency stop." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'security', label: 'Security' }, { id: 'claude', label: 'Claude' }, { id: 'system', label: 'System' }]} />
      {tab === 'security' && <SecurityTab />}
      {tab === 'claude' && <ClaudeConnect />}
      {tab === 'system' && <SystemPanel />}
      <p className="mt-8 text-[13px] text-zinc-600 dark:text-zinc-400">
        Looking for something else? {can('ai.configure') && <><Link className="font-medium text-brand-700 hover:underline dark:text-brand-300" href="/api-management">API Management</Link>, </>}
        <Link className="font-medium text-brand-700 hover:underline dark:text-brand-300" href="/team">Team</Link>, <Link className="font-medium text-brand-700 hover:underline dark:text-brand-300" href="/brand">Brand Kit</Link> or <Link className="font-medium text-brand-700 hover:underline dark:text-brand-300" href="/integrations">platform app keys</Link>.
      </p>
    </div>
  );
}
