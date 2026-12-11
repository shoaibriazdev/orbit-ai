/**
 * Provider-neutral LLM client. Adapters call each provider's official HTTP API directly
 * (no SDK lock-in). API keys are passed in at call time and never logged.
 */

export const PROVIDER_KINDS = ['anthropic', 'gemini', 'openai', 'deepseek', 'ollama', 'openai_compatible'] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];

export interface ProviderKindInfo {
  kind: ProviderKind;
  label: string;
  defaultBaseUrl: string;
  needsKey: boolean;
  modelHint: string;
  docsUrl: string;
}

export const PROVIDER_KIND_INFO: Record<ProviderKind, ProviderKindInfo> = {
  anthropic: {
    kind: 'anthropic',
    label: 'Claude (Anthropic API)',
    defaultBaseUrl: 'https://api.anthropic.com',
    needsKey: true,
    modelHint: 'Use "Test connection" to list the models your key can use',
    docsUrl: 'https://docs.claude.com',
  },
  gemini: {
    kind: 'gemini',
    label: 'Google Gemini API',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    needsKey: true,
    modelHint: 'Use "Test connection" to list available models',
    docsUrl: 'https://ai.google.dev/gemini-api/docs',
  },
  openai: {
    kind: 'openai',
    label: 'OpenAI API',
    defaultBaseUrl: 'https://api.openai.com/v1',
    needsKey: true,
    modelHint: 'Use "Test connection" to list available models',
    docsUrl: 'https://platform.openai.com/docs',
  },
  deepseek: {
    kind: 'deepseek',
    label: 'DeepSeek API',
    defaultBaseUrl: 'https://api.deepseek.com',
    needsKey: true,
    modelHint: 'Use "Test connection" to list available models',
    docsUrl: 'https://api-docs.deepseek.com',
  },
  ollama: {
    kind: 'ollama',
    label: 'Ollama (local models)',
    defaultBaseUrl: 'http://localhost:11434',
    needsKey: false,
    modelHint: 'Install a model first, e.g. `ollama pull qwen2.5:7b`',
    docsUrl: 'https://ollama.com',
  },
  openai_compatible: {
    kind: 'openai_compatible',
    label: 'OpenAI-compatible endpoint (vLLM, LM Studio, OpenRouter, …)',
    defaultBaseUrl: '',
    needsKey: false,
    modelHint: 'Base URL should end with /v1',
    docsUrl: '',
  },
};

export interface ProviderConfig {
  kind: ProviderKind;
  baseUrl: string;
  apiKey?: string | null;
  timeoutMs?: number;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CompletionRequest {
  model: string;
  system?: string;
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
}

export interface CompletionResult {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly status: number | null,
    public readonly retryable: boolean,
  ) {
    super(message);
  }
}

type FetchLike = typeof fetch;

function trimSlash(u: string): string {
  return u.replace(/\/+$/, '');
}

async function call(fetchImpl: FetchLike, url: string, init: RequestInit, timeoutMs: number): Promise<any> {
  let res: Response;
  try {
    res = await fetchImpl(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw new ProviderError(`Network error: ${(err as Error).message}`, null, true);
  }
  const text = await res.text();
  if (res.status >= 300 && res.status < 400) throw new ProviderError('Provider redirected; redirects are not followed', res.status, false);
  if (!res.ok) {
    let msg = text.slice(0, 300);
    try {
      const j = JSON.parse(text);
      msg = j?.error?.message ?? j?.message ?? j?.error ?? msg;
    } catch {
      /* not json */
    }
    const retryable = res.status === 429 || res.status >= 500;
    throw new ProviderError(`HTTP ${res.status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`, res.status, retryable);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError('Provider returned a non-JSON response', res.status, false);
  }
}

function headers(cfg: ProviderConfig): Record<string, string> {
  const h: Record<string, string> = { 'content-type': 'application/json' };
  switch (cfg.kind) {
    case 'anthropic':
      if (cfg.apiKey) h['x-api-key'] = cfg.apiKey;
      h['anthropic-version'] = '2023-06-01';
      break;
    case 'gemini':
      if (cfg.apiKey) h['x-goog-api-key'] = cfg.apiKey;
      break;
    case 'ollama':
      break;
    default:
      if (cfg.apiKey) h.authorization = `Bearer ${cfg.apiKey}`;
  }
  return h;
}

/** Lists models — proves the endpoint is reachable and the key is accepted. */
export async function listModels(cfg: ProviderConfig, fetchImpl: FetchLike = fetch): Promise<string[]> {
  const base = trimSlash(cfg.baseUrl);
  const t = cfg.timeoutMs ?? 15000;
  switch (cfg.kind) {
    case 'anthropic': {
      const j = await call(fetchImpl, `${base}/v1/models?limit=100`, { headers: headers(cfg) }, t);
      return (j.data ?? []).map((m: any) => String(m.id));
    }
    case 'gemini': {
      const j = await call(fetchImpl, `${base}/v1beta/models?pageSize=100`, { headers: headers(cfg) }, t);
      return (j.models ?? []).map((m: any) => String(m.name).replace(/^models\//, ''));
    }
    case 'ollama': {
      const j = await call(fetchImpl, `${base}/api/tags`, { headers: headers(cfg) }, t);
      return (j.models ?? []).map((m: any) => String(m.name));
    }
    default: {
      const j = await call(fetchImpl, `${base}/models`, { headers: headers(cfg) }, t);
      return (j.data ?? []).map((m: any) => String(m.id));
    }
  }
}

export async function complete(cfg: ProviderConfig, req: CompletionRequest, fetchImpl: FetchLike = fetch): Promise<CompletionResult> {
  const base = trimSlash(cfg.baseUrl);
  const t = cfg.timeoutMs ?? 120000;
  const maxTokens = req.maxTokens ?? 1024;
  switch (cfg.kind) {
    case 'anthropic': {
      const j = await call(
        fetchImpl,
        `${base}/v1/messages`,
        {
          method: 'POST',
          headers: headers(cfg),
          body: JSON.stringify({
            model: req.model,
            max_tokens: maxTokens,
            ...(req.system ? { system: req.system } : {}),
            ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
            messages: req.messages,
          }),
        },
        t,
      );
      const text = (j.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
      return { text, model: j.model ?? req.model, inputTokens: j.usage?.input_tokens ?? 0, outputTokens: j.usage?.output_tokens ?? 0 };
    }
    case 'gemini': {
      const j = await call(
        fetchImpl,
        `${base}/v1beta/models/${encodeURIComponent(req.model)}:generateContent`,
        {
          method: 'POST',
          headers: headers(cfg),
          body: JSON.stringify({
            ...(req.system ? { systemInstruction: { parts: [{ text: req.system }] } } : {}),
            contents: req.messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
            generationConfig: { maxOutputTokens: maxTokens, ...(req.temperature !== undefined ? { temperature: req.temperature } : {}) },
          }),
        },
        t,
      );
      const parts = j.candidates?.[0]?.content?.parts ?? [];
      return {
        text: parts.map((p: any) => p.text ?? '').join(''),
        model: req.model,
        inputTokens: j.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: j.usageMetadata?.candidatesTokenCount ?? 0,
      };
    }
    case 'ollama': {
      const j = await call(
        fetchImpl,
        `${base}/api/chat`,
        {
          method: 'POST',
          headers: headers(cfg),
          body: JSON.stringify({
            model: req.model,
            stream: false,
            messages: [...(req.system ? [{ role: 'system', content: req.system }] : []), ...req.messages],
            options: { num_predict: maxTokens, ...(req.temperature !== undefined ? { temperature: req.temperature } : {}) },
          }),
        },
        t,
      );
      return { text: j.message?.content ?? '', model: j.model ?? req.model, inputTokens: j.prompt_eval_count ?? 0, outputTokens: j.eval_count ?? 0 };
    }
    default: {
      const j = await call(
        fetchImpl,
        `${base}/chat/completions`,
        {
          method: 'POST',
          headers: headers(cfg),
          body: JSON.stringify({
            model: req.model,
            max_tokens: maxTokens,
            ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
            messages: [...(req.system ? [{ role: 'system', content: req.system }] : []), ...req.messages],
          }),
        },
        t,
      );
      return {
        text: j.choices?.[0]?.message?.content ?? '',
        model: j.model ?? req.model,
        inputTokens: j.usage?.prompt_tokens ?? 0,
        outputTokens: j.usage?.completion_tokens ?? 0,
      };
    }
  }
}

export function costUsd(inputTokens: number, outputTokens: number, priceInPerM: number, priceOutPerM: number): number {
  return (inputTokens * priceInPerM + outputTokens * priceOutPerM) / 1_000_000;
}

export interface RoutedProvider {
  id: string;
  label: string;
  config: ProviderConfig;
  models: string[]; // default model first, then fallbacks
  priceInputPerM: number;
  priceOutputPerM: number;
  /** Return a reason string to skip this provider (e.g. budget reached), or null to use it. */
  skipReason?: string | null;
}

export interface Attempt {
  providerId: string;
  model: string;
  ok: boolean;
  error?: string;
  skipped?: string;
}

export interface RoutedResult extends CompletionResult {
  providerId: string;
  providerLabel: string;
  costUsd: number;
  attempts: Attempt[];
}

export class AllProvidersFailedError extends Error {
  constructor(public readonly attempts: Attempt[]) {
    super(
      attempts.length === 0
        ? 'No enabled AI provider is configured'
        : `All AI providers failed: ${attempts.map((a) => `${a.providerId}/${a.model}: ${a.skipped ?? a.error}`).join('; ')}`,
    );
  }
}

/** Try providers in priority order and each provider's models in order; fall back on errors. */
export async function completeWithFallback(
  providers: RoutedProvider[],
  req: Omit<CompletionRequest, 'model'>,
  fetchImpl: FetchLike = fetch,
): Promise<RoutedResult> {
  const attempts: Attempt[] = [];
  for (const p of providers) {
    if (p.skipReason) {
      attempts.push({ providerId: p.id, model: p.models[0] ?? '', ok: false, skipped: p.skipReason });
      continue;
    }
    for (const model of p.models) {
      try {
        const r = await complete(p.config, { ...req, model }, fetchImpl);
        attempts.push({ providerId: p.id, model, ok: true });
        return {
          ...r,
          providerId: p.id,
          providerLabel: p.label,
          costUsd: costUsd(r.inputTokens, r.outputTokens, p.priceInputPerM, p.priceOutputPerM),
          attempts,
        };
      } catch (err) {
        attempts.push({ providerId: p.id, model, ok: false, error: (err as Error).message });
        // A non-retryable auth error means other models on this provider will fail too.
        if (err instanceof ProviderError && (err.status === 401 || err.status === 403)) break;
      }
    }
  }
  throw new AllProvidersFailedError(attempts);
}
