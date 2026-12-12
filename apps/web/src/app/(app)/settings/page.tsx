'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, OctagonAlert, Plus, ShieldCheck, XCircle } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, Empty, ErrorText, Field, Input, PageHeader, Select, Tabs, Textarea } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';
import { useApi, usePermissions } from '@/lib/hooks';
import { useSession } from '@/lib/session';

type Tab = 'ai' | 'usage' | 'members' | 'security' | 'platform';

interface Kind { kind: string; label: string; defaultBaseUrl: string; needsKey: boolean; modelHint: string }
interface Provider {
  id: string; kind: string; label: string; baseUrl: string; hasApiKey: boolean; defaultModel: string; fallbackModels: string[]; priority: number; enabled: boolean;
  monthlyBudgetUsd: number | null; priceInputPerM: number; priceOutputPerM: number; spentThisMonthUsd: number | null; lastTest: { at: string; ok: boolean; message: string } | null;
}

function ProviderForm({ orgId, kinds, onDone }: { orgId: string; kinds: Kind[]; onDone: () => void }) {
  const [f, setF] = useState({ kind: 'anthropic', label: '', baseUrl: '', apiKey: '', defaultModel: '', fallbackModels: '', priority: 100, monthlyBudgetUsd: '', priceInputPerM: '0', priceOutputPerM: '0' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const info = kinds.find((k) => k.kind === f.kind);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api(`/orgs/${orgId}/ai/providers`, {
        body: {
          kind: f.kind, label: f.label || info?.label, baseUrl: f.baseUrl || undefined, apiKey: f.apiKey || undefined, defaultModel: f.defaultModel,
          fallbackModels: f.fallbackModels.split(',').map((s) => s.trim()).filter(Boolean), priority: Number(f.priority),
          monthlyBudgetUsd: f.monthlyBudgetUsd === '' ? null : Number(f.monthlyBudgetUsd), priceInputPerM: Number(f.priceInputPerM), priceOutputPerM: Number(f.priceOutputPerM),
        },
      });
      onDone();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={save} className="grid gap-4 p-5 md:grid-cols-2">
      <Field label="Provider">
        <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{kinds.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}</Select>
      </Field>
      <Field label="Display name"><Input value={f.label} placeholder={info?.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
      <Field label="Base URL" hint={info?.defaultBaseUrl ? `Default: ${info.defaultBaseUrl}` : 'Required'}><Input value={f.baseUrl} placeholder={info?.defaultBaseUrl} onChange={(e) => setF({ ...f, baseUrl: e.target.value })} /></Field>
      <Field label={info?.needsKey ? 'API key (required)' : 'API key (optional)'} hint="Encrypted on the server; never shown again."><Input type="password" autoComplete="off" value={f.apiKey} onChange={(e) => setF({ ...f, apiKey: e.target.value })} /></Field>
      <Field label="Default model" hint={info?.modelHint}><Input required value={f.defaultModel} onChange={(e) => setF({ ...f, defaultModel: e.target.value })} /></Field>
      <Field label="Fallback models" hint="Comma separated, tried in order if the default fails"><Input value={f.fallbackModels} onChange={(e) => setF({ ...f, fallbackModels: e.target.value })} /></Field>
      <Field label="Priority" hint="Lower is tried first across providers"><Input type="number" min={1} max={1000} value={f.priority} onChange={(e) => setF({ ...f, priority: Number(e.target.value) })} /></Field>
      <Field label="Monthly budget (USD)" hint="Leave empty for no limit. Needs prices below to count cost."><Input type="number" min={0} step="0.01" value={f.monthlyBudgetUsd} onChange={(e) => setF({ ...f, monthlyBudgetUsd: e.target.value })} /></Field>
      <Field label="Price per 1M input tokens (USD)" hint="Copy from the provider's pricing page"><Input type="number" min={0} step="0.0001" value={f.priceInputPerM} onChange={(e) => setF({ ...f, priceInputPerM: e.target.value })} /></Field>
      <Field label="Price per 1M output tokens (USD)"><Input type="number" min={0} step="0.0001" value={f.priceOutputPerM} onChange={(e) => setF({ ...f, priceOutputPerM: e.target.value })} /></Field>
      <div className="flex items-center gap-3 md:col-span-2">
        <Button type="submit" loading={busy}>Save provider</Button>
        <ErrorText error={error} />
      </div>
    </form>
  );
}

function AiTab({ orgId }: { orgId: string }) {
  const perms = usePermissions();
  const kinds = useApi<{ kinds: Kind[] }>('/ai/provider-kinds');
  const list = useApi<{ providers: Provider[] }>(`/orgs/${orgId}/ai/providers`);
  const [adding, setAdding] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('Reply with one short sentence confirming you work.');
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const test = async (id: string) => {
    setTesting(id);
    try { await api(`/orgs/${orgId}/ai/providers/${id}/test`, { body: {} }); } catch { /* result is stored on the provider */ }
    await list.reload();
    setTesting(null);
  };
  const toggle = async (p: Provider) => {
    await api(`/orgs/${orgId}/ai/providers/${p.id}`, { method: 'PATCH', body: { enabled: !p.enabled } });
    await list.reload();
  };
  const tryIt = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await api<any>(`/orgs/${orgId}/ai/complete`, { body: { prompt, purpose: 'settings-test', maxTokens: 200 } });
      setResult(`${r.text}\n\n— ${r.provider} · ${r.model} · ${r.inputTokens}+${r.outputTokens} tokens · $${r.costUsd.toFixed(6)}${r.attempts.length > 1 ? ` · fallback used (${r.attempts.length} attempts)` : ''}`);
    } catch (e) { setResult(`Error: ${(e as Error).message}`); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="AI providers" description="Tried in priority order; if one fails or reaches its budget, the next is used." action={perms.has('ai.configure') && <Button size="sm" onClick={() => setAdding((a) => !a)}><Plus className="h-4 w-4" /> Add provider</Button>} />
        {adding && kinds.data && <div className="border-b border-zinc-100 dark:border-ink-800"><ProviderForm orgId={orgId} kinds={kinds.data.kinds} onDone={() => { setAdding(false); void list.reload(); }} /></div>}
        <div className="divide-y divide-zinc-100 dark:divide-ink-800">
          {list.data?.providers.length === 0 && <div className="p-5"><Empty title="No AI provider yet">Add Claude, Gemini, OpenAI, DeepSeek, Ollama or any OpenAI-compatible endpoint. Nothing is assumed to be configured.</Empty></div>}
          {list.data?.providers.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
              <div className="min-w-56 flex-1">
                <div className="flex items-center gap-2">
                  <p className="font-medium">{p.label}</p>
                  <Badge>{p.kind}</Badge>
                  {!p.enabled && <Badge tone="amber">Disabled</Badge>}
                  {p.hasApiKey ? <Badge tone="green"><KeyRound className="h-3 w-3" /> Key stored</Badge> : <Badge>No key</Badge>}
                </div>
                <p className="mt-1 text-xs text-zinc-500">{p.defaultModel}{p.fallbackModels.length ? ` → ${p.fallbackModels.join(' → ')}` : ''} · priority {p.priority}</p>
                <p className="text-xs text-zinc-500">
                  Spent this month ${(p.spentThisMonthUsd ?? 0).toFixed(4)}{p.monthlyBudgetUsd !== null ? ` of $${p.monthlyBudgetUsd.toFixed(2)}` : ' (no budget limit)'}
                  {p.priceInputPerM === 0 && p.priceOutputPerM === 0 && ' · prices not set, cost shows $0'}
                </p>
                {p.lastTest && (
                  <p className={`mt-1 flex items-center gap-1 text-xs ${p.lastTest.ok ? 'text-emerald-600' : 'text-red-600'}`}>
                    {p.lastTest.ok ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />} {p.lastTest.message} · {timeAgo(p.lastTest.at)}
                  </p>
                )}
              </div>
              {perms.has('ai.configure') && (
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" loading={testing === p.id} onClick={() => test(p.id)}>Test connection</Button>
                  <Button size="sm" variant="ghost" onClick={() => toggle(p)}>{p.enabled ? 'Disable' : 'Enable'}</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>
      {list.data && list.data.providers.length > 0 && perms.has('ai.use') && (
        <Card>
          <CardHeader title="Try it" description="Sends a real request through the fallback router and records usage." />
          <div className="space-y-3 p-5">
            <Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} />
            <Button onClick={tryIt} loading={busy}>Send</Button>
            {result && <pre className="whitespace-pre-wrap rounded-xl bg-zinc-50 p-4 text-sm dark:bg-ink-850">{result}</pre>}
          </div>
        </Card>
      )}
    </div>
  );
}

function UsageTab({ orgId }: { orgId: string }) {
  const u = useApi<{ byModel: any[]; byDay: { day: string; tokens: number; costUsd: number }[] }>(`/orgs/${orgId}/ai/usage?days=30`);
  const max = Math.max(1, ...(u.data?.byDay.map((d) => d.tokens) ?? [1]));
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Tokens per day" description="Last 30 days" />
        <div className="flex h-40 items-end gap-1 p-5">
          {u.data?.byDay.length === 0 && <p className="text-sm text-zinc-500">No AI usage yet.</p>}
          {u.data?.byDay.map((d) => (
            <div key={d.day} title={`${d.day}: ${d.tokens} tokens, $${d.costUsd.toFixed(4)}`} className="flex-1 rounded-t bg-brand-500/80" style={{ height: `${Math.max(4, (d.tokens / max) * 100)}%` }} />
          ))}
        </div>
      </Card>
      <Card>
        <CardHeader title="By provider and model" />
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-zinc-500"><tr><th className="px-5 py-2">Provider</th><th>Model</th><th>Calls</th><th>Failures</th><th>Input</th><th>Output</th><th className="pr-5">Cost</th></tr></thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-ink-800">
            {u.data?.byModel.map((r) => (
              <tr key={`${r.provider_id}-${r.model}`}><td className="px-5 py-2">{r.label ?? '—'}</td><td>{r.model}</td><td>{r.calls}</td><td>{r.failures}</td><td>{r.input_tokens.toLocaleString()}</td><td>{r.output_tokens.toLocaleString()}</td><td className="pr-5">${r.cost_usd.toFixed(4)}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function MembersTab({ orgId }: { orgId: string }) {
  const perms = usePermissions();
  const m = useApi<{ members: any[] }>(`/orgs/${orgId}/members`);
  const [f, setF] = useState({ email: '', name: '', role: 'editor' });
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null); setMsg(null);
    try {
      const r = await api<{ tempPassword: string | null }>(`/orgs/${orgId}/members`, { body: f });
      setMsg(r.tempPassword ? `Member created. One-time password (copy now, it will not be shown again): ${r.tempPassword}` : 'Existing user added to this organization.');
      setF({ email: '', name: '', role: 'editor' });
      await m.reload();
    } catch (err) { setError((err as Error).message); }
  };
  const update = async (userId: string, body: Record<string, string>) => {
    try { await api(`/orgs/${orgId}/members/${userId}`, { method: 'PATCH', body }); await m.reload(); } catch (err) { alert((err as Error).message); }
  };
  const roles = ['owner', 'admin', 'manager', 'editor', 'reviewer', 'analyst'];
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Members" />
        <div className="divide-y divide-zinc-100 dark:divide-ink-800">
          {m.data?.members.map((x) => (
            <div key={x.user_id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              <div className="min-w-48 flex-1"><p className="font-medium">{x.name}</p><p className="text-xs text-zinc-500">{x.email}</p></div>
              {x.totp_enabled ? <Badge tone="green">2FA on</Badge> : <Badge tone="amber">2FA off</Badge>}
              {x.status === 'removed' && <Badge tone="red">Removed</Badge>}
              {perms.has('org.members.manage') ? (
                <Select className="h-8 w-32" value={x.role} onChange={(e) => update(x.user_id, { role: e.target.value })}>{roles.map((r) => <option key={r}>{r}</option>)}</Select>
              ) : <Badge>{x.role}</Badge>}
              {perms.has('org.members.manage') && (
                <Button size="sm" variant="ghost" onClick={() => update(x.user_id, { status: x.status === 'removed' ? 'active' : 'removed' })}>{x.status === 'removed' ? 'Restore' : 'Remove'}</Button>
              )}
            </div>
          ))}
        </div>
      </Card>
      {perms.has('org.members.manage') && (
        <Card>
          <CardHeader title="Add member" description="No email service is connected yet, so new users get a one-time password to share privately." />
          <form onSubmit={add} className="grid gap-4 p-5 md:grid-cols-4">
            <Field label="Email"><Input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Name"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Role"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{roles.map((r) => <option key={r}>{r}</option>)}</Select></Field>
            <div className="flex items-end"><Button type="submit">Add member</Button></div>
            {msg && <div className="md:col-span-4"><Alert tone="green">{msg}</Alert></div>}
            <div className="md:col-span-4"><ErrorText error={error} /></div>
          </form>
        </Card>
      )}
    </div>
  );
}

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
    const c = prompt('Enter a current 6-digit code to turn off 2FA');
    if (!c) return;
    try { await api('/auth/2fa/disable', { body: { code: c } }); await reloadMe(); } catch (e) { alert((e as Error).message); }
  };
  const changePw = async (e: React.FormEvent) => {
    e.preventDefault(); setPwMsg(null);
    try { await api('/auth/password', { body: pw }); setPwMsg('Password changed. Other sessions were signed out.'); setPw({ currentPassword: '', newPassword: '' }); }
    catch (err) { setPwMsg((err as Error).message); }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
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

function PlatformTab() {
  const s = useApi<{ autopilot: { globalStopped: boolean } }>('/platform/settings');
  const set = async (stopped: boolean) => {
    if (stopped && !confirm('Stop ALL automatic actions for EVERY organization?')) return;
    await api('/platform/autopilot', { body: { stopped } });
    await s.reload();
  };
  return (
    <Card>
      <CardHeader title="Platform emergency stop" description="Overrides every organization. Use if something goes wrong system-wide." />
      <div className="flex items-center justify-between p-5">
        <span className="text-sm">{s.data?.autopilot.globalStopped ? 'All automation is stopped' : 'Automation allowed (subject to each organization\'s own stop)'}</span>
        {s.data?.autopilot.globalStopped ? <Button variant="secondary" onClick={() => set(false)}>Resume platform</Button> : <Button variant="danger" onClick={() => set(true)}><OctagonAlert className="h-4 w-4" /> Stop everything</Button>}
      </div>
    </Card>
  );
}

export default function SettingsPage() {
  const { orgId, me } = useSession();
  const [tab, setTab] = useState<Tab>('ai');
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab') as Tab | null;
    if (t && ['ai', 'usage', 'members', 'security', 'platform'].includes(t)) setTab(t);
  }, []);
  const tabs: { id: Tab; label: string }[] = [
    { id: 'ai', label: 'AI providers' },
    { id: 'usage', label: 'AI usage' },
    { id: 'members', label: 'Members' },
    { id: 'security', label: 'Security' },
    ...(me?.user.isPlatformAdmin ? [{ id: 'platform' as Tab, label: 'Platform' }] : []),
  ];
  return (
    <div>
      <PageHeader title="Settings" description="API keys are encrypted on the server and never sent back to the browser." />
      <Tabs value={tab} onChange={setTab} tabs={tabs} />
      {tab === 'security' && <SecurityTab />}
      {tab === 'platform' && <PlatformTab />}
      {orgId && tab === 'ai' && <AiTab orgId={orgId} />}
      {orgId && tab === 'usage' && <UsageTab orgId={orgId} />}
      {orgId && tab === 'members' && <MembersTab orgId={orgId} />}
    </div>
  );
}
