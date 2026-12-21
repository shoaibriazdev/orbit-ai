'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Archive, Play, Plus, Workflow } from 'lucide-react';
import { PLATFORMS } from '@aisos/core/content';
import { Alert, Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, PageHeader, Select, Skeleton, Switch, Textarea, toast, toastError } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface Rule { id: string; name: string; summary: string; enabled: boolean; nextRunAt: string | null; lastRunAt: string | null; lastResult: string | null; lastError: string | null; runCount: number; trigger: any; action: any }
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function AutomationPage() {
  const { orgId, companyId, company, can } = useSession();
  const list = useApi<{ automations: Rule[] }>(orgId && companyId ? `/orgs/${orgId}/workspaces/${companyId}/automations` : null);
  const [open, setOpen] = useState(false);
  if (!companyId || !company) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;
  const patch = async (r: Rule, body: Record<string, unknown>, msg: string) => {
    try { await api(`/orgs/${orgId}/automations/${r.id}`, { method: 'PATCH', body }); toast(msg); await list.reload(); } catch (e) { toastError(e); }
  };
  const runNow = async (r: Rule) => {
    try { await api(`/orgs/${orgId}/automations/${r.id}/run`, { body: {} }); toast('It runs within a minute'); } catch (e) { toastError(e); }
  };
  const rules = list.data?.automations ?? [];
  return (
    <div className="space-y-6">
      <PageHeader title="Automation Builder" description={`Rules for ${company.name}: when something happens in Orbit, Orbit does something. Rules write drafts, send drafts for approval and notify people. They never approve, schedule or publish.`}
        actions={can('content.write') && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New rule</Button>} />
      {!list.data ? <Skeleton className="h-40" /> : !rules.length ? (
        <Empty icon={<Workflow />} title="No rules yet" action={can('content.write') && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New rule</Button>}>
          For example: every Monday at 9:00, write 3 LinkedIn drafts. Or: when news about billing arrives, write a draft.
        </Empty>
      ) : (
        <div className="space-y-3">
          {rules.map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex flex-wrap items-start gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><h3 className="font-semibold">{r.name}</h3>{!r.enabled && <Badge>Off</Badge>}</div>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{r.summary}</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Ran {r.runCount} time{r.runCount === 1 ? '' : 's'}{r.lastRunAt ? `, last ${timeAgo(r.lastRunAt)}` : ''}{r.lastResult ? `: ${r.lastResult}` : ''}
                    {r.enabled && r.trigger?.type === 'schedule' && r.nextRunAt ? ` · Next: ${new Date(r.nextRunAt).toLocaleString()}` : ''}
                  </p>
                  {r.lastError && <p className="mt-1 text-xs text-red-600">Last try failed: {r.lastError}</p>}
                </div>
                {can('content.write') && (
                  <div className="flex items-center gap-2">
                    <Switch checked={r.enabled} onChange={(v) => patch(r, { enabled: v }, v ? 'Rule on' : 'Rule off')} label={r.enabled ? 'On' : 'Off'} />
                    <Button variant="ghost" size="sm" disabled={!r.enabled} onClick={() => runNow(r)}><Play className="h-4 w-4" /> Run now</Button>
                    <Button variant="ghost" size="sm" onClick={() => patch(r, { archived: true }, 'Rule archived')}><Archive className="h-4 w-4" /> Archive</Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      <Alert title="What rules can do">Write drafts with AI (from a brief or from a news story), send new drafts for approval, and notify the team. A person still approves and publishes every post.</Alert>
      <NewRule open={open} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); void list.reload(); }} canAi={can('ai.use')} />
    </div>
  );
}

function NewRule({ open, onClose, onSaved, canAi }: { open: boolean; onClose: () => void; onSaved: () => void; canAi: boolean }) {
  const { orgId, companyId } = useSession();
  const [name, setName] = useState('');
  const [when, setWhen] = useState<'schedule' | 'news' | 'post_status'>('schedule');
  const [every, setEvery] = useState<'day' | 'week'>('week');
  const [at, setAt] = useState('09:00');
  const [weekday, setWeekday] = useState('1');
  const [source, setSource] = useState<'any' | 'news' | 'trends'>('any');
  const [keywords, setKeywords] = useState('');
  const [status, setStatus] = useState('generated');
  const [what, setWhat] = useState<'draft_posts' | 'send_for_approval' | 'notify'>('draft_posts');
  const [brief, setBrief] = useState('');
  const [platforms, setPlatforms] = useState<string[]>(['linkedin']);
  const [count, setCount] = useState('1');
  const [language, setLanguage] = useState('English');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const save = async () => {
    setBusy(true);
    try {
      const trigger = when === 'schedule' ? { type: 'schedule', every, at, weekday: every === 'week' ? Number(weekday) : undefined, tz }
        : when === 'news' ? { type: 'news', source, keywords: keywords.split(',').map((k) => k.trim()).filter((k) => k.length > 1) } : { type: 'post_status', status };
      const action = what === 'draft_posts' ? { type: 'draft_posts', brief, platforms, count: Number(count), language } : what === 'notify' ? { type: 'notify', message } : { type: 'send_for_approval' };
      await api(`/orgs/${orgId}/workspaces/${companyId}/automations`, { body: { name: name.trim() || 'New rule', trigger, action } });
      toast('Rule saved');
      onSaved();
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const actions = when === 'post_status' ? [['send_for_approval', 'Send it for approval'], ['notify', 'Notify the team']] : [['draft_posts', 'Write drafts with AI'], ['notify', 'Notify the team']];
  return (
    <Modal open={open} onClose={onClose} title="New rule" size="lg" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save rule</Button></>}>
      <div className="space-y-4">
        <Field label="Name"><Input maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Monday LinkedIn tips" /></Field>
        <Field label="When">
          <Select value={when} onChange={(e) => { const v = e.target.value as typeof when; setWhen(v); setWhat(v === 'post_status' ? 'send_for_approval' : 'draft_posts'); }}>
            <option value="schedule">At a set time</option><option value="news">A new news story or trend arrives</option><option value="post_status">A post reaches a status</option>
          </Select>
        </Field>
        {when === 'schedule' && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Every"><Select value={every} onChange={(e) => setEvery(e.target.value as 'day' | 'week')}><option value="day">Day</option><option value="week">Week</option></Select></Field>
            {every === 'week' && <Field label="Day"><Select value={weekday} onChange={(e) => setWeekday(e.target.value)}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</Select></Field>}
            <Field label={`Time (${tz})`}><Input type="time" value={at} onChange={(e) => setAt(e.target.value)} /></Field>
          </div>
        )}
        {when === 'news' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="From"><Select value={source} onChange={(e) => setSource(e.target.value as typeof source)}><option value="any">News and trends</option><option value="news">News feeds</option><option value="trends">Trending searches</option></Select></Field>
            <Field label="Words to look for (optional)" hint="Separate with commas. Empty means every story."><Input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="billing, Medicare" /></Field>
          </div>
        )}
        {when === 'post_status' && (
          <Field label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="generated">AI draft is ready</option><option value="draft">Draft</option><option value="pending_approval">Waiting for approval</option><option value="approved">Approved</option><option value="published">Published</option><option value="failed">Failed</option>
          </Select></Field>
        )}
        <Field label="Then">
          <Select value={what} onChange={(e) => setWhat(e.target.value as typeof what)}>{actions.map(([id, l]) => <option key={id} value={id} disabled={id === 'send_for_approval' && !['generated', 'draft'].includes(status)}>{l}</option>)}</Select>
        </Field>
        {what === 'draft_posts' && (
          <>
            {!canAi && <Alert tone="amber">Your role cannot use AI, so it cannot save this rule.</Alert>}
            <Field label={when === 'news' ? 'Angle (optional)' : 'What the posts are about'}><Textarea rows={3} maxLength={2000} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder={when === 'news' ? 'What it means for small clinics' : 'One practical billing tip for clinic owners'} /></Field>
            <Field label="Platforms">
              <div className="flex flex-wrap gap-2">
                {PLATFORMS.map((p) => (
                  <label key={p.id} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" checked={platforms.includes(p.id)} onChange={(e) => setPlatforms(e.target.checked ? [...platforms, p.id].slice(0, 5) : platforms.filter((x) => x !== p.id))} /> {p.name}
                  </label>
                ))}
              </div>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={when === 'news' ? 'Stories per run' : 'Drafts each time'}><Select value={count} onChange={(e) => setCount(e.target.value)}>{[1, 2, 3, 5, 7, 10].map((n) => <option key={n}>{n}</option>)}</Select></Field>
              <Field label="Language"><Input maxLength={40} value={language} onChange={(e) => setLanguage(e.target.value)} /></Field>
            </div>
          </>
        )}
        {what === 'notify' && <Field label="Message (optional)"><Input maxLength={300} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>}
      </div>
    </Modal>
  );
}
