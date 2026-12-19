'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, KeyRound, Pause, Plus, XCircle } from 'lucide-react';
import { DayBars } from '@/components/charts';
import { Alert, ask, Badge, Button, Card, CardHeader, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Skeleton, Switch, Tabs, toast, toastError } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';
import { money, num } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface Kind { kind: string; label: string; defaultBaseUrl: string | null; needsKey: boolean; defaultModel: string; fallbackModels: string[]; imageModel: string | null; defaultTier: Tier; freeNote?: string | null; keyUrl?: string | null; docsUrl?: string | null; capabilities: string[] }
type Tier = 'free_quota' | 'paid' | 'local';
interface Provider {
  id: string; kind: string; label: string; baseUrl: string; hasApiKey: boolean; defaultModel: string; fallbackModels: string[]; priority: number; enabled: boolean; monthlyBudgetUsd: number | null; priceInputPerM: number; priceOutputPerM: number;
  tier: Tier; imageModel: string | null; pricePerImage: number; workspaceId: string | null; dailyRequestLimit: number | null; cooldownUntil: string | null; limits: any; models: string[]; spentThisMonthUsd: number; requestsToday: number; lastTest: { at: string; ok: boolean; message: string } | null;
}
interface AiSettings { freeMode: boolean; monthlyBudgetUsd: number | null; routes: { workspaceId: string | null; task: string; providerId: string; model: string | null }[] }

const TIER: Record<Tier, { label: string; hint: string; tone: 'green' | 'amber' | 'brand' }> = {
  free_quota: { label: 'Free quota', tone: 'green', hint: 'Used in Free mode. Choose this only if your key has no billing attached.' },
  paid: { label: 'Paid', tone: 'amber', hint: 'Never used while Free mode is on.' },
  local: { label: 'On this computer', tone: 'brand', hint: 'Runs on your own machine and costs nothing.' },
};
const val = (n: number | null) => (n === null || n === 0 ? '' : String(n));

function ProviderDialog({ kinds, provider, onClose, onSaved }: { kinds: Kind[]; provider: Provider | null; onClose: () => void; onSaved: (id: string) => void }) {
  const { orgId, companies } = useSession();
  const [kind, setKind] = useState(provider?.kind ?? 'groq');
  const info = kinds.find((k) => k.kind === kind)!;
  const from = (k: Kind) => ({
    label: k.label, baseUrl: k.defaultBaseUrl ?? '', apiKey: '', defaultModel: k.defaultModel, fallbackModels: k.fallbackModels.join(', '), imageModel: k.imageModel ?? '', tier: k.defaultTier,
    priority: '100', budget: '', inPrice: '', outPrice: '', imgPrice: '', workspaceId: '', daily: '',
  });
  const [f, setF] = useState(() => provider ? {
    label: provider.label, baseUrl: provider.baseUrl, apiKey: '', defaultModel: provider.defaultModel, fallbackModels: provider.fallbackModels.join(', '), imageModel: provider.imageModel ?? '', tier: provider.tier, priority: String(provider.priority),
    budget: provider.monthlyBudgetUsd === null ? '' : String(provider.monthlyBudgetUsd), inPrice: val(provider.priceInputPerM), outPrice: val(provider.priceOutputPerM), imgPrice: val(provider.pricePerImage), workspaceId: provider.workspaceId ?? '', daily: val(provider.dailyRequestLimit),
  } : from(info));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    const body: Record<string, unknown> = {
      label: f.label, baseUrl: f.baseUrl || undefined, defaultModel: f.defaultModel, fallbackModels: f.fallbackModels.split(',').map((s) => s.trim()).filter(Boolean), imageModel: f.imageModel || null, tier: f.tier, priority: Number(f.priority) || 100,
      monthlyBudgetUsd: f.budget === '' ? null : Number(f.budget), priceInputPerM: Number(f.inPrice) || 0, priceOutputPerM: Number(f.outPrice) || 0, pricePerImage: Number(f.imgPrice) || 0, workspaceId: f.workspaceId || null, dailyRequestLimit: f.daily ? Number(f.daily) : null,
      ...(f.apiKey ? { apiKey: f.apiKey } : {}),
    };
    try {
      const r = provider ? await api<{ provider: Provider }>(`/orgs/${orgId}/ai/providers/${provider.id}`, { method: 'PATCH', body }) : await api<{ provider: Provider }>(`/orgs/${orgId}/ai/providers`, { body: { ...body, kind } });
      onSaved(r.provider.id);
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={provider ? `Edit ${provider.label}` : 'Add an AI provider'} size="lg">
      <form onSubmit={save} autoComplete="off" className="grid gap-4 sm:grid-cols-2">
        {!provider && (
          <Field label="Provider" className="sm:col-span-2"><Select value={kind} onChange={(e) => { setKind(e.target.value); setF(from(kinds.find((k) => k.kind === e.target.value)!)); }}>{kinds.map((k) => <option key={k.kind} value={k.kind}>{k.label}{k.defaultTier === 'free_quota' ? ' (has a free quota)' : k.defaultTier === 'local' ? ' (on this computer)' : ''}</option>)}</Select></Field>
        )}
        {info.freeNote && <p className="text-[13px] text-zinc-600 sm:col-span-2 dark:text-zinc-400">{info.freeNote}</p>}
        <Field label="API key" className="sm:col-span-2" hint={<>Encrypted on your server and never shown again. {info.keyUrl && <a className="font-medium text-brand-700 underline dark:text-brand-300" href={info.keyUrl} target="_blank" rel="noreferrer">Get a key <ExternalLink className="inline h-3 w-3" /></a>}</>}>
          <Input type="password" autoComplete="new-password" spellCheck={false} data-1p-ignore placeholder={provider?.hasApiKey ? 'A key is saved. Leave empty to keep it.' : info.needsKey ? 'Paste the key here' : 'Not needed for this provider'} value={f.apiKey} onChange={set('apiKey')} />
        </Field>
        <Field label="Name"><Input required value={f.label} onChange={set('label')} /></Field>
        <Field label="Cost type" hint={TIER[f.tier].hint}><Select value={f.tier} onChange={set('tier')}>{Object.entries(TIER).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
        <Field label="Text model" hint={provider?.models.length ? `${provider.models.length} models found in the last test` : 'Save and test to load the list of models'}><Input required list="models" value={f.defaultModel} onChange={set('defaultModel')} /></Field>
        <Field label="Picture model" hint="Leave empty if this provider should not make pictures"><Input list="models" value={f.imageModel} onChange={set('imageModel')} /></Field>
        <datalist id="models">{provider?.models.map((m) => <option key={m} value={m} />)}</datalist>
        <details className="sm:col-span-2" open={kind === 'cloudflare' || !info.defaultBaseUrl}>
          <summary className="text-sm font-medium text-brand-700 dark:text-brand-300">Limits, prices and address</summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Server address" className="sm:col-span-2"><Input value={f.baseUrl} onChange={set('baseUrl')} placeholder="https://…/v1" /></Field>
            <Field label="Backup models" hint="Separated by commas, tried in this order"><Input value={f.fallbackModels} onChange={set('fallbackModels')} /></Field>
            <Field label="Priority" hint="The lowest number is tried first"><Input type="number" min={1} max={1000} value={f.priority} onChange={set('priority')} /></Field>
            <Field label="Only for this company"><Select value={f.workspaceId} onChange={set('workspaceId')}><option value="">All companies</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Requests per day" hint="Stops before the provider's own limit"><Input type="number" min={1} value={f.daily} onChange={set('daily')} placeholder="No limit" /></Field>
            <Field label="Monthly budget (USD)" hint="Works only when the prices are filled in"><Input type="number" min={0} step="0.01" value={f.budget} onChange={set('budget')} placeholder="No limit" /></Field>
            <Field label="Price per picture (USD)"><Input type="number" min={0} step="0.0001" value={f.imgPrice} onChange={set('imgPrice')} /></Field>
            <Field label="Price per 1M input tokens (USD)"><Input type="number" min={0} step="0.0001" value={f.inPrice} onChange={set('inPrice')} /></Field>
            <Field label="Price per 1M output tokens (USD)"><Input type="number" min={0} step="0.0001" value={f.outPrice} onChange={set('outPrice')} /></Field>
          </div>
        </details>
        <div className="flex flex-wrap items-center justify-end gap-3 sm:col-span-2"><ErrorText error={error} /><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Save and test</Button></div>
      </form>
    </Modal>
  );
}

function Providers() {
  const { orgId, companies, can } = useSession();
  const admin = can('ai.configure');
  const kinds = useApi<{ kinds: Kind[]; tasks: { id: string; label: string }[] }>('/ai/provider-kinds');
  const list = useApi<{ providers: Provider[] }>(orgId ? `/orgs/${orgId}/ai/providers` : null);
  const settings = useApi<AiSettings>(orgId ? `/orgs/${orgId}/ai/settings` : null);
  const [dialog, setDialog] = useState<Provider | 'new' | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [routeFor, setRouteFor] = useState('');
  const [budget, setBudget] = useState('');
  useEffect(() => { if (settings.data) setBudget(settings.data.monthlyBudgetUsd === null ? '' : String(settings.data.monthlyBudgetUsd)); }, [settings.data]);

  const test = async (id: string) => {
    setTesting(id);
    try { const r = await api<{ ok: boolean; message: string }>(`/orgs/${orgId}/ai/providers/${id}/test`, { body: {} }); toast(r.message, r.ok ? 'ok' : 'error'); } catch (e) { toastError(e); }
    await list.reload(); setTesting(null);
  };
  const patch = async (id: string, body: object) => { try { await api(`/orgs/${orgId}/ai/providers/${id}`, { method: 'PATCH', body }); await Promise.all([list.reload(), settings.reload()]); } catch (e) { toastError(e); } };
  const saveSettings = async (body: object) => { try { await api(`/orgs/${orgId}/ai/settings`, { method: 'PATCH', body }); await settings.reload(); } catch (e) { toastError(e); } };
  const setFree = async (on: boolean) => {
    if (!on && (await ask({ title: 'Allow paid AI providers?', confirm: 'Allow paid providers', body: <p>Providers marked “Paid” can then be used, and your provider may charge you. Set a monthly budget first.</p> })) === null) return;
    await saveSettings({ freeMode: on });
  };
  const remove = async (p: Provider) => {
    if ((await ask({ title: `Remove ${p.label}?`, confirm: 'Remove', danger: true, body: <p>Its saved key is wiped from this server. The usage history stays. To stop the key completely, also delete it on the provider's website.</p> })) === null) return;
    await patch(p.id, { archived: true }); toast(`${p.label} removed`);
  };

  if (list.error) return <Alert tone="red" title="Providers could not be loaded">{list.error}</Alert>;
  if (!list.data || !settings.data || !kinds.data) return <div className="space-y-4"><Skeleton className="h-28" /><Skeleton className="h-64" /></div>;
  const s = settings.data;
  const usable = list.data.providers.filter((p) => p.enabled);
  const onlyPaid = s.freeMode && usable.length > 0 && usable.every((p) => p.tier === 'paid');
  return (
    <div className="space-y-5">
      <Card className="grid gap-6 p-5 md:grid-cols-2">
        <Switch disabled={!admin} checked={s.freeMode} onChange={setFree} label="Free mode" hint="Only free quotas and models on this computer are used. When a quota is used up, campaigns wait and continue later." />
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void saveSettings({ monthlyBudgetUsd: budget === '' ? null : Number(budget) }).then(() => toast('Budget saved')); }}>
          <Field label="Monthly budget for all providers (USD)" className="flex-1"><Input disabled={!admin} type="number" min={0} step="0.01" placeholder="No limit" value={budget} onChange={(e) => setBudget(e.target.value)} /></Field>
          {admin && <Button type="submit" variant="secondary">Save</Button>}
        </form>
      </Card>
      {onlyPaid && <Alert tone="amber" title="No provider can be used right now">Free mode is on and all your providers are paid. Add a free one, such as Groq, or turn Free mode off.</Alert>}

      <Card>
        <CardHeader title="Providers" description="Tried from the lowest priority number. If one fails or reaches a limit, the next one is used." action={admin && <Button size="sm" onClick={() => setDialog('new')}><Plus className="h-4 w-4" /> Add provider</Button>} />
        {list.data.providers.length === 0 && <div className="p-5 pt-2"><Empty icon={<KeyRound />} title="No AI provider yet" action={admin && <Button onClick={() => setDialog('new')}>Add a provider</Button>}>Groq and Gemini have a free quota. Create a key on their website, then paste it here yourself.</Empty></div>}
        <ul className="divide-y divide-zinc-100 dark:divide-ink-800">
          {list.data.providers.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
              <div className="min-w-56 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">{p.label}<Badge tone={TIER[p.tier].tone}>{TIER[p.tier].label}</Badge>{!p.enabled && <Badge>Off</Badge>}{p.workspaceId && <Badge tone="brand">{companies.find((c) => c.id === p.workspaceId)?.name ?? 'One company'}</Badge>}</p>
                <p className="mt-1 text-[13px] text-zinc-600 dark:text-zinc-400">{[p.defaultModel, p.imageModel && `pictures: ${p.imageModel}`].filter(Boolean).join(', ')}</p>
                {p.lastTest
                  ? <p className={`mt-1 flex items-start gap-1.5 text-[13px] ${p.lastTest.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>{p.lastTest.ok ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}<span>{p.lastTest.message} Tested {timeAgo(p.lastTest.at)}.</span></p>
                  : <p className="mt-1 text-[13px] text-amber-800 dark:text-amber-200">Not tested yet</p>}
                {p.cooldownUntil && <p className="mt-1 flex items-center gap-1.5 text-[13px] text-amber-800 dark:text-amber-200"><Pause className="h-3.5 w-3.5" /> Limit reached, waiting until {new Date(p.cooldownUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>}
              </div>
              <dl className="flex gap-6 text-[13px] tabular-nums">
                <div><dt className="text-zinc-500 dark:text-zinc-400">Today</dt><dd>{p.requestsToday}{p.dailyRequestLimit ? ` / ${p.dailyRequestLimit}` : ''} requests</dd></div>
                <div><dt className="text-zinc-500 dark:text-zinc-400">This month</dt><dd>{money(p.spentThisMonthUsd)}{p.monthlyBudgetUsd !== null ? ` / ${money(p.monthlyBudgetUsd)}` : ''}</dd></div>
                <div><dt className="text-zinc-500 dark:text-zinc-400">Key</dt><dd>{p.hasApiKey ? '••••••••' : 'None'}</dd></div>
              </dl>
              {admin && <div className="flex gap-1"><Button size="sm" variant="secondary" loading={testing === p.id} onClick={() => test(p.id)}>Test</Button><Button size="sm" variant="ghost" onClick={() => setDialog(p)}>Edit</Button><Button size="sm" variant="ghost" onClick={() => patch(p.id, { enabled: !p.enabled })}>{p.enabled ? 'Turn off' : 'Turn on'}</Button><Button size="sm" variant="ghost" onClick={() => remove(p)}>Remove</Button></div>}
            </li>
          ))}
        </ul>
      </Card>

      {list.data.providers.length > 0 && (
        <Card>
          <CardHeader title="Which AI does what" description="Automatic follows the priority order. A company's own choice wins over the general one." action={<Select aria-label="Company" className="h-9 w-48" value={routeFor} onChange={(e) => setRouteFor(e.target.value)}><option value="">All companies</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>} />
          <div className="divide-y divide-zinc-100 px-5 pb-2 dark:divide-ink-800">
            {kinds.data.tasks.map((t) => {
              const r = s.routes.find((x) => x.task === t.id && (x.workspaceId ?? '') === routeFor);
              const p = list.data!.providers.find((x) => x.id === r?.providerId);
              const put = (providerId: string | null, model: string | null) => saveSettings({ route: { workspaceId: routeFor || null, task: t.id, providerId, model } });
              return (
                <div key={t.id} className="grid items-center gap-3 py-2.5 text-sm sm:grid-cols-[1fr_14rem_16rem]">
                  <span>{t.label}</span>
                  <Select aria-label={`Provider for ${t.label}`} className="h-9" disabled={!admin} value={r?.providerId ?? ''} onChange={(e) => put(e.target.value || null, null)}><option value="">Automatic</option>{list.data!.providers.filter((x) => t.id !== 'image' || x.imageModel).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select>
                  {p ? <Input key={`${r?.providerId}${r?.model}`} aria-label={`Model for ${t.label}`} className="h-9" disabled={!admin} list={`m-${t.id}`} defaultValue={r?.model ?? ''} placeholder={(t.id === 'image' ? p.imageModel : p.defaultModel) ?? ''} onBlur={(e) => e.target.value !== (r?.model ?? '') && put(p.id, e.target.value || null)} /> : <span className="text-[13px] text-zinc-500 dark:text-zinc-400">Uses the first available provider</span>}
                  {p && <datalist id={`m-${t.id}`}>{p.models.map((m) => <option key={m} value={m} />)}</datalist>}
                </div>
              );
            })}
          </div>
        </Card>
      )}
      {dialog && <ProviderDialog kinds={kinds.data.kinds} provider={dialog === 'new' ? null : dialog} onClose={() => setDialog(null)} onSaved={(id) => { setDialog(null); void list.reload().then(() => test(id)); }} />}
    </div>
  );
}

function Usage() {
  const { orgId } = useSession();
  const [days, setDays] = useState('30');
  const u = useApi<{ byModel: any[]; byDay: { day: string; tokens: number; costUsd: number }[] }>(orgId ? `/orgs/${orgId}/ai/usage?days=${days}` : null);
  if (!u.data) return <Skeleton className="h-72" />;
  const byDay = new Map(u.data.byDay.map((d) => [d.day, d.tokens]));
  const rows = Array.from({ length: Number(days) }, (_, i) => { const day = new Date(Date.now() - (Number(days) - 1 - i) * 864e5).toISOString().slice(0, 10); return { day, tokens: byDay.get(day) ?? 0 }; });
  return (
    <div className="space-y-5">
      <Card><CardHeader title="Tokens per day" action={<Select aria-label="Period" className="h-9 w-36" value={days} onChange={(e) => setDays(e.target.value)}><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option></Select>} /><div className="px-5 pb-5"><DayBars rows={rows} series={[{ key: 'tokens', label: 'tokens' }]} empty="No AI requests in this period." /></div></Card>
      <Card><CardHeader title="By model" /><div className="scroll-thin overflow-x-auto px-5 pb-4"><table className="w-full min-w-[40rem] text-sm"><thead className="text-left text-xs text-zinc-500 dark:text-zinc-400"><tr>{['Provider', 'Model', 'Requests', 'Failed', 'Tokens', 'Pictures', 'Cost'].map((h, i) => <th key={h} className={`pb-2 font-medium ${i > 1 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody className="tabular-nums">{u.data.byModel.map((r) => <tr key={`${r.provider_id}${r.model}`} className="border-t border-zinc-100 dark:border-ink-800"><td className="py-2">{r.label ?? 'Removed'}</td><td>{r.model}</td><td className="text-right">{num(r.calls)}</td><td className="text-right">{num(r.failures)}</td><td className="text-right">{num(r.input_tokens + r.output_tokens)}</td><td className="text-right">{num(r.images)}</td><td className="text-right">{money(r.cost_usd)}</td></tr>)}</tbody></table>
        {u.data.byModel.length === 0 && <p className="text-sm text-zinc-500 dark:text-zinc-400">Nothing yet.</p>}</div></Card>
    </div>
  );
}

export default function ApiManagementPage() {
  const [tab, setTab] = useState<'providers' | 'usage'>('providers');
  return (
    <div>
      <PageHeader title="API Management" description="Connect AI providers, set limits and decide which AI does which job." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'providers', label: 'Providers' }, { id: 'usage', label: 'Usage and cost' }]} />
      {tab === 'providers' ? <Providers /> : <Usage />}
    </div>
  );
}
