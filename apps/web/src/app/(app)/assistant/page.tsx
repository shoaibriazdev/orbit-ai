'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Bot, Send } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, Empty, PageHeader, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface Turn { prompt: string; text?: string; meta?: string; error?: string; grounding?: { brand: boolean; facts: number } }

export default function AssistantPage() {
  const { orgId, companyId, companies } = useSession();
  const company = companies.find((c) => c.id === companyId);
  const providers = useApi<{ providers: { id: string; enabled: boolean }[] }>(orgId ? `/orgs/${orgId}/ai/providers` : null);
  const [prompt, setPrompt] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || !orgId) return;
    const p = prompt;
    setPrompt('');
    setBusy(true);
    setTurns((t) => [...t, { prompt: p }]);
    try {
      const r = await api<any>(`/orgs/${orgId}/ai/complete`, { body: { prompt: p, workspaceId: companyId ?? undefined, useCompanyContext: !!companyId, purpose: 'assistant' } });
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, text: r.text, grounding: r.grounding, meta: `${r.provider} · ${r.model} · ${r.inputTokens + r.outputTokens} tokens · $${r.costUsd.toFixed(5)}` } : x)));
    } catch (err) {
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, error: (err as Error).message } : x)));
    } finally {
      setBusy(false);
    }
  };

  const noProvider = providers.data && providers.data.providers.filter((p) => p.enabled).length === 0;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="AI Assistant" description={company ? `Answers use ${company.name}'s brand profile and verified knowledge only.` : 'Select a company to use its brand context.'} />
      {noProvider && (
        <div className="mb-4"><Alert tone="amber" title="No AI provider configured">Add Claude, Gemini, OpenAI, DeepSeek, Ollama or a compatible endpoint in <Link href="/settings?tab=ai" className="font-medium underline">Settings → AI providers</Link>.</Alert></div>
      )}
      <div className="mb-4"><Alert>AI output is a draft. Automatic fact-checking against the knowledge base arrives in M4 — review prices and claims before using them.</Alert></div>
      <Card>
        <CardHeader title="Conversation" description="Each message is sent on its own (no memory between messages yet)." />
        <div className="space-y-4 p-5">
          {turns.length === 0 && <Empty icon={<Bot className="h-8 w-8" />} title="Ask anything about this company">e.g. “Write 3 Instagram caption ideas for our screen repair service.”</Empty>}
          {turns.map((t, i) => (
            <div key={i} className="space-y-2">
              <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-brand-600 px-4 py-2 text-sm text-white">{t.prompt}</div>
              {t.text !== undefined && (
                <div className="max-w-[90%] rounded-2xl rounded-bl-sm border border-zinc-200 bg-white px-4 py-3 text-sm dark:border-ink-700 dark:bg-ink-850">
                  <p className="whitespace-pre-wrap">{t.text}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                    <span>{t.meta}</span>
                    {t.grounding && <Badge tone={t.grounding.facts > 0 ? 'green' : 'amber'}>{t.grounding.brand ? 'Brand profile' : 'No brand profile'} · {t.grounding.facts} verified facts</Badge>}
                  </div>
                </div>
              )}
              {t.error && <Alert tone="red">{t.error}</Alert>}
              {t.text === undefined && !t.error && <p className="text-xs text-zinc-500">Thinking…</p>}
            </div>
          ))}
        </div>
        <form onSubmit={send} className="flex items-end gap-3 border-t border-zinc-100 p-4 dark:border-ink-800">
          <Textarea className="min-h-12" rows={2} placeholder="Type a message (English or Roman Urdu)…" value={prompt} onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement).requestSubmit(); } }} />
          <Button type="submit" loading={busy} disabled={!prompt.trim()}><Send className="h-4 w-4" /></Button>
        </form>
      </Card>
    </div>
  );
}
