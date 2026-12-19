/**
 * One place that decides which AI provider may be used, calls it, and records what it cost.
 * Used by the API (interactive) and the worker (campaigns), so both obey the same limits.
 */
import {
  AllProvidersFailedError, completeWithFallback, costUsd, generateImage, PROVIDER_KIND_INFO, ProviderError,
  type Attempt, type ImageResult, type ProviderKind, type RoutedProvider,
} from '@aisos/ai';
import { assertUrlAllowed, findPrivateData, openForOrg } from '@aisos/core';
import { withTenant, type Db } from '@aisos/db';

export const TASKS = {
  strategy: 'Campaign strategy',
  caption: 'Posts and captions',
  carousel: 'Carousel text',
  script: 'Video and voice scripts',
  translate: 'Translation',
  research: 'Research and analysis',
  assistant: 'AI assistant',
  image: 'Images',
} as const;
export type Task = keyof typeof TASKS;
export const isTask = (t: string): t is Task => t in TASKS;

export type AiErrorCode = 'NO_PROVIDER' | 'NEEDS_PAYMENT' | 'BUDGET' | 'LIMIT' | 'PRIVATE_DATA' | 'AI_FAILED';
export class AiUnavailableError extends Error {
  constructor(public readonly code: AiErrorCode, message: string, public readonly retryAt: Date | null = null, public readonly attempts: Attempt[] = []) {
    super(message);
  }
}

export interface RunScope {
  orgId: string;
  workspaceId?: string | null;
  actorId?: string | null;
  task: Task;
  purpose?: string;
  providerId?: string | null;
  model?: string | null;
  /** The worker may wait this long when a provider asks for a short pause. */
  patienceMs?: number;
}

interface Row { [k: string]: any }
interface Routed extends RoutedProvider { row: Row; skipCode?: AiErrorCode; retryAt?: Date }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function spentByProvider(db: Db): Promise<Map<string, number>> {
  const r = await db.query("select provider_id, coalesce(sum(cost_usd),0) s from ai_usage where created_at >= date_trunc('month', now()) group by provider_id");
  return new Map(r.rows.map((x) => [x.provider_id, Number(x.s)]));
}

const nextUtcDay = () => { const d = new Date(); d.setUTCHours(24, 0, 0, 0); return d; };

/** Providers in the order they will be tried, each with the reason it must be skipped, if any. */
export async function loadRoute(db: Db, s: RunScope, privateFound: string[]): Promise<Routed[]> {
  const org = (await db.query('select dek_wrapped, free_mode, monthly_ai_budget_usd from orgs where id = $1', [s.orgId])).rows[0];
  const spent = await spentByProvider(db);
  const orgSpent = [...spent.values()].reduce((a, b) => a + b, 0);
  const image = s.task === 'image';
  const rows: Row[] = (
    await db.query(
      `select p.*, (select count(*) from ai_usage u where u.provider_id = p.id and u.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc')::int used_today
         from ai_providers p
        where p.enabled and p.archived_at is null and ($1::uuid is null or p.id = $1)
          and (p.workspace_id is null or p.workspace_id = $2::uuid)
        order by (p.workspace_id is null), p.priority, p.created_at`,
      [s.providerId ?? null, s.workspaceId ?? null],
    )
  ).rows;
  // A route set for the company wins over the one set for everybody.
  const route = (
    await db.query(
      `select * from ai_task_routes where task = $1 and (workspace_id is null or workspace_id = $2::uuid) order by (workspace_id is null) limit 1`,
      [s.task, s.workspaceId ?? null],
    )
  ).rows[0];
  if (route?.provider_id && !s.providerId) rows.sort((a, b) => Number(b.id === route.provider_id) - Number(a.id === route.provider_id));

  return rows
    .filter((p) => PROVIDER_KIND_INFO[p.kind as ProviderKind].capabilities.includes(image ? 'image' : 'text') && (!image || p.image_model))
    .map((p) => {
      const kind = p.kind as ProviderKind;
      let models: string[] = image ? [p.image_model] : [p.default_model, ...p.fallback_models];
      if (route?.provider_id === p.id && route.model) models = [route.model, ...models.filter((m) => m !== route.model)];
      if (s.model) models = [s.model, ...models.filter((m) => m !== s.model)];
      const paid = p.tier === 'paid';
      const budget = p.monthly_budget_usd === null ? null : Number(p.monthly_budget_usd);
      const orgBudget = org.monthly_ai_budget_usd === null ? null : Number(org.monthly_ai_budget_usd);
      let skip: { code: AiErrorCode; reason: string; at?: Date } | null = null;
      if (privateFound.length && p.tier !== 'local') skip = { code: 'PRIVATE_DATA', reason: `the text seems to contain ${privateFound.join(' and ')}; private data is never sent to an outside AI service` };
      else if (org.free_mode && paid) skip = { code: 'NEEDS_PAYMENT', reason: 'Free mode is on and this provider costs money' };
      else if (p.cooldown_until && new Date(p.cooldown_until) > new Date()) skip = { code: 'LIMIT', reason: `free limit reached, available again at ${new Date(p.cooldown_until).toISOString()}`, at: new Date(p.cooldown_until) };
      else if (p.daily_request_limit && p.used_today >= p.daily_request_limit) skip = { code: 'LIMIT', reason: `daily limit of ${p.daily_request_limit} requests reached`, at: nextUtcDay() };
      else if (budget !== null && (spent.get(p.id) ?? 0) >= budget && (paid || budget > 0)) skip = { code: 'BUDGET', reason: `monthly budget of $${budget.toFixed(2)} reached` };
      else if (paid && orgBudget !== null && orgSpent >= orgBudget) skip = { code: 'BUDGET', reason: `total monthly AI budget of $${orgBudget.toFixed(2)} reached` };
      if (!skip && kind === 'openrouter' && p.tier === 'free_quota') {
        models = models.filter((m) => m.endsWith(':free'));
        if (!models.length) skip = { code: 'NEEDS_PAYMENT', reason: 'only OpenRouter models ending in ":free" are free' };
      }
      return {
        id: p.id, label: p.label, row: p, models,
        config: { kind, baseUrl: p.base_url, apiKey: p.api_key_enc ? openForOrg(org.dek_wrapped, p.api_key_enc, `ai_provider:${p.id}`) : null },
        priceInputPerM: Number(p.price_input_per_m), priceOutputPerM: Number(p.price_output_per_m),
        skipReason: skip?.reason ?? null, skipCode: skip?.code, retryAt: skip?.at,
      };
    });
}

/** Turns "nothing could be used" into one clear reason a person can act on. */
function explain(providers: Routed[], image: boolean, attempts: Attempt[] = []): AiUnavailableError {
  if (!providers.length) {
    return new AiUnavailableError('NO_PROVIDER', image ? 'No image provider is set up. Add one with an image model under API Management.' : 'No AI provider is set up. Add one under API Management.');
  }
  const limited = providers.filter((p) => p.skipCode === 'LIMIT').map((p) => p.retryAt!).sort((a, b) => +a - +b)[0] ?? null;
  const details = attempts.filter((a) => a.error || a.skipped).map((a) => `${providers.find((p) => p.id === a.providerId)?.label ?? 'AI'}: ${a.error ?? a.skipped}`);
  const text = [...new Set(details.length ? details : providers.map((p) => `${p.label}: ${p.skipReason}`))].join('; ');
  const hit = attempts.find((a) => a.status === 429);
  if (hit || limited) {
    const at = hit ? new Date(Date.now() + (hit.retryAfterMs ?? 60_000)) : limited!;
    return new AiUnavailableError('LIMIT', `The AI limit is used up for now. ${text}`, limited && limited < at ? limited : at, attempts);
  }
  if (attempts.some((a) => a.status === 402)) return new AiUnavailableError('NEEDS_PAYMENT', `This provider needs payment or credit. ${text}`, null, attempts);
  for (const code of ['PRIVATE_DATA', 'NEEDS_PAYMENT', 'BUDGET'] as const) {
    if (providers.every((p) => p.skipCode) && providers.some((p) => p.skipCode === code)) return new AiUnavailableError(code, text, null, attempts);
  }
  return new AiUnavailableError('AI_FAILED', text, null, attempts);
}

async function checkUrls(list: Routed[]) {
  for (const p of list) {
    if (p.skipReason) continue;
    try {
      await assertUrlAllowed(p.config.baseUrl, { allowPrivate: process.env.AI_ALLOW_PRIVATE_ENDPOINTS === 'true' });
    } catch (err) {
      p.skipReason = `address not allowed: ${(err as Error).message}`;
    }
  }
}

interface Usage { providerId: string | null; model: string; input?: number; output?: number; images?: number; cost?: number; error?: string }
async function record(s: RunScope, rows: Usage[]) {
  if (!rows.length) return;
  await withTenant(s.orgId, async (db) => {
    for (const u of rows) {
      await db.query(
        `insert into ai_usage (org_id, workspace_id, provider_id, model, purpose, input_tokens, output_tokens, images, cost_usd, ok, error, actor_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [s.orgId, s.workspaceId ?? null, u.providerId, u.model, s.purpose ?? s.task, u.input ?? 0, u.output ?? 0, u.images ?? 0, u.cost ?? 0, !u.error, u.error?.slice(0, 300) ?? null, s.actorId ?? null],
      );
    }
  });
}

/** Remember how long a provider asked us to stay away, so the next job does not hammer it. */
async function coolDown(s: RunScope, attempts: Attempt[]) {
  const limited = attempts.filter((a) => a.status === 429);
  if (!limited.length) return;
  await withTenant(s.orgId, async (db) => {
    for (const a of limited) {
      await db.query('update ai_providers set cooldown_until = now() + make_interval(secs => $2) where id = $1', [a.providerId, Math.min(86_400, Math.max(5, (a.retryAfterMs ?? 60_000) / 1000))]);
    }
  });
}

export interface TextInput { system?: string; prompt: string; maxTokens?: number; temperature?: number; json?: boolean }
export interface TextOutput { text: string; providerId: string; provider: string; model: string; inputTokens: number; outputTokens: number; costUsd: number; truncated: boolean; attempts: Attempt[] }

export async function runText(s: RunScope, input: TextInput): Promise<TextOutput> {
  const priv = findPrivateData(`${input.system ?? ''}\n${input.prompt}`);
  let waited = 0;
  for (;;) {
    const providers = await withTenant(s.orgId, (db) => loadRoute(db, s, priv));
    if (!providers.length) throw explain(providers, false);
    await checkUrls(providers);
    let error: AiUnavailableError;
    try {
      const r = await completeWithFallback(providers, { system: input.system, messages: [{ role: 'user', content: input.prompt }], maxTokens: input.maxTokens ?? 1200, temperature: input.temperature, json: input.json });
      await record(s, [
        ...r.attempts.filter((a) => a.error).map((a) => ({ providerId: a.providerId, model: a.model, error: a.error })),
        { providerId: r.providerId, model: r.model, input: r.inputTokens, output: r.outputTokens, cost: r.costUsd },
      ]);
      await coolDown(s, r.attempts);
      if (r.limits) await withTenant(s.orgId, (db) => db.query('update ai_providers set last_limits = $2 where id = $1', [r.providerId, JSON.stringify(r.limits)]));
      return { text: r.text, providerId: r.providerId, provider: r.providerLabel, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costUsd: r.costUsd, truncated: !!r.truncated, attempts: r.attempts };
    } catch (err) {
      if (!(err instanceof AllProvidersFailedError)) throw err;
      await record(s, err.attempts.filter((a) => a.error).map((a) => ({ providerId: a.providerId, model: a.model, error: a.error })));
      await coolDown(s, err.attempts);
      error = explain(providers, false, err.attempts);
    }
    const wait = error.code === 'LIMIT' && error.retryAt ? Math.max(1000, +error.retryAt - Date.now()) + 500 : Infinity;
    if (waited + wait > (s.patienceMs ?? 0)) throw error;
    waited += wait;
    await sleep(wait);
  }
}

export interface ImageInput { prompt: string; width: number; height: number; seed?: number; transparent?: boolean }
export async function runImage(s: Omit<RunScope, 'task'>, input: ImageInput): Promise<ImageResult & { provider: string; providerId: string; costUsd: number }> {
  const scope: RunScope = { ...s, task: 'image' };
  const providers = await withTenant(s.orgId, (db) => loadRoute(db, scope, findPrivateData(input.prompt)));
  if (!providers.length) throw explain(providers, true);
  await checkUrls(providers);
  const attempts: Attempt[] = [];
  for (const p of providers) {
    if (p.skipReason) { attempts.push({ providerId: p.id, model: '-', ok: false, skipped: p.skipReason }); continue; }
    for (const model of p.models) {
      try {
        const r = await generateImage(p.config, { ...input, model });
        const cost = Number(p.row.price_per_image);
        await record(scope, [...attempts.filter((a) => a.error).map((a) => ({ providerId: a.providerId, model: a.model, error: a.error })), { providerId: p.id, model, images: 1, cost }]);
        await coolDown(scope, attempts);
        return { ...r, provider: p.label, providerId: p.id, costUsd: cost };
      } catch (err) {
        const pe = err instanceof ProviderError ? err : null;
        attempts.push({ providerId: p.id, model, ok: false, error: (err as Error).message, status: pe?.status ?? null, retryAfterMs: pe?.retryAfterMs ?? null });
        if (pe && !pe.retryable && [401, 402, 403].includes(pe.status ?? 0)) break; // the key is refused: other models will not help
      }
    }
  }
  await record(scope, attempts.filter((a) => a.error).map((a) => ({ providerId: a.providerId, model: a.model, error: a.error })));
  await coolDown(scope, attempts);
  throw explain(providers, true, attempts);
}

export { costUsd };
