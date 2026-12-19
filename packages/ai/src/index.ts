/**
 * Provider-neutral LLM client. Adapters call each provider's official HTTP API directly
 * (no SDK lock-in). API keys are passed in at call time and never logged.
 */

export const PROVIDER_KINDS = [
  'groq', 'anthropic', 'gemini', 'openai', 'pollinations', 'openrouter', 'huggingface', 'deepseek', 'mistral',
  'together', 'cloudflare', 'cerebras', 'ollama', 'openai_compatible',
] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];
export type Tier = 'free_quota' | 'paid' | 'local';
export type Capability = 'text' | 'image';

export interface ProviderKindInfo {
  kind: ProviderKind;
  label: string;
  defaultBaseUrl: string;
  needsKey: boolean;
  modelHint: string;
  docsUrl: string;
  keyUrl: string;
  capabilities: Capability[];
  defaultTier: Tier;
  /** What "free" means here. The user confirms it on their own account. */
  freeNote: string;
  defaultModel: string;
  fallbackModels: string[];
  imageModel: string | null;
}

const LIST = 'Use "Test connection" to list the models your key can use';
const PAID = 'Paid API. Free mode will not use it.';
const k = (kind: ProviderKind, label: string, defaultBaseUrl: string, o: Partial<ProviderKindInfo>): ProviderKindInfo => ({
  kind, label, defaultBaseUrl, needsKey: true, modelHint: LIST, docsUrl: '', keyUrl: '', capabilities: ['text'], defaultTier: 'paid',
  freeNote: PAID, defaultModel: '', fallbackModels: [], imageModel: null, ...o,
});

export const PROVIDER_KIND_INFO: Record<ProviderKind, ProviderKindInfo> = {
  groq: k('groq', 'Groq', 'https://api.groq.com/openai/v1', {
    docsUrl: 'https://console.groq.com/docs', keyUrl: 'https://console.groq.com/keys', defaultTier: 'free_quota',
    freeNote: 'Free while your Groq account is on the Free plan. Small daily and per-minute limits apply; jobs wait when they are used up.',
    defaultModel: 'openai/gpt-oss-120b', fallbackModels: ['openai/gpt-oss-20b'],
  }),
  anthropic: k('anthropic', 'Claude (Anthropic API)', 'https://api.anthropic.com', {
    docsUrl: 'https://platform.claude.com/docs', keyUrl: 'https://platform.claude.com/settings/keys', defaultModel: 'claude-opus-5-5',
  }),
  gemini: k('gemini', 'Google Gemini API', 'https://generativelanguage.googleapis.com', {
    docsUrl: 'https://ai.google.dev/gemini-api/docs', keyUrl: 'https://aistudio.google.com/apikey', capabilities: ['text', 'image'],
    freeNote: 'Some models are free on projects without billing. Mark this provider free only if your project has no billing account.',
  }),
  openai: k('openai', 'OpenAI API', 'https://api.openai.com/v1', {
    docsUrl: 'https://platform.openai.com/docs', keyUrl: 'https://platform.openai.com/api-keys', capabilities: ['text', 'image'],
  }),
  pollinations: k('pollinations', 'Pollinations', 'https://gen.pollinations.ai/v1', {
    docsUrl: 'https://gen.pollinations.ai/docs', keyUrl: 'https://enter.pollinations.ai', capabilities: ['text', 'image'],
    freeNote: 'Uses your Pollinations balance. Mark it free only if your account receives free balance and has no payment method.',
    defaultModel: 'openai/gpt-5.4-nano', imageModel: 'tongyi-mai/z-image-turbo',
  }),
  openrouter: k('openrouter', 'OpenRouter', 'https://openrouter.ai/api/v1', {
    docsUrl: 'https://openrouter.ai/docs', keyUrl: 'https://openrouter.ai/settings/keys',
    freeNote: 'Only models whose name ends in ":free" cost nothing. When marked free, other models are refused.',
  }),
  huggingface: k('huggingface', 'Hugging Face Inference', 'https://router.huggingface.co/v1', {
    docsUrl: 'https://huggingface.co/docs/inference-providers', keyUrl: 'https://huggingface.co/settings/tokens', capabilities: ['text', 'image'],
    freeNote: 'Accounts get a small monthly credit. Mark it free only if no payment method is set.',
  }),
  deepseek: k('deepseek', 'DeepSeek API', 'https://api.deepseek.com', { docsUrl: 'https://api-docs.deepseek.com', keyUrl: 'https://platform.deepseek.com/api_keys' }),
  mistral: k('mistral', 'Mistral', 'https://api.mistral.ai/v1', {
    docsUrl: 'https://docs.mistral.ai', keyUrl: 'https://console.mistral.ai/api-keys',
    freeNote: 'Mark it free only if your workspace is on the free plan. Check there how your data is used.',
  }),
  together: k('together', 'Together AI', 'https://api.together.xyz/v1', {
    docsUrl: 'https://docs.together.ai', keyUrl: 'https://api.together.ai/settings/api-keys', capabilities: ['text', 'image'], imageModel: 'black-forest-labs/FLUX.1-schnell',
  }),
  cloudflare: k('cloudflare', 'Cloudflare Workers AI', 'https://api.cloudflare.com/client/v4/accounts/ACCOUNT_ID/ai/v1', {
    docsUrl: 'https://developers.cloudflare.com/workers-ai/', keyUrl: 'https://dash.cloudflare.com/profile/api-tokens', capabilities: ['text', 'image'],
    modelHint: 'Replace ACCOUNT_ID in the base URL with your Cloudflare account ID', defaultTier: 'free_quota',
    freeNote: 'Has a daily free allowance on the Workers Free plan. On a paid plan, extra use is billed: choose Paid then.',
    defaultModel: '@cf/openai/gpt-oss-120b', imageModel: '@cf/black-forest-labs/flux-1-schnell',
  }),
  cerebras: k('cerebras', 'Cerebras', 'https://api.cerebras.ai/v1', {
    docsUrl: 'https://inference-docs.cerebras.ai', keyUrl: 'https://cloud.cerebras.ai', defaultModel: 'gpt-oss-120b',
    freeNote: 'Mark it free only if your account is on the free tier.',
  }),
  ollama: k('ollama', 'Ollama (local models)', 'http://localhost:11434', {
    needsKey: false, modelHint: 'Install a model first, for example: ollama pull qwen3:4b', docsUrl: 'https://ollama.com', defaultTier: 'local',
    freeNote: 'Runs on your own computer. No cost and nothing leaves it.',
  }),
  openai_compatible: k('openai_compatible', 'Custom OpenAI-compatible endpoint', '', {
    needsKey: false, capabilities: ['text', 'image'], modelHint: 'Base URL should end with /v1 (vLLM, LM Studio, llama.cpp and others)', freeNote: 'Choose Local if it runs on your own machine.',
  }),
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
  /** Ask for a JSON object. The caller must still parse defensively. */
  json?: boolean;
}

/** Rate-limit facts a provider reported in its response headers. */
export interface Limits {
  remainingRequests?: number;
  limitRequests?: number;
  remainingTokens?: number;
  limitTokens?: number;
  resetRequests?: string;
  resetTokens?: string;
  at: string;
}

export interface CompletionResult {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  truncated?: boolean;
  limits?: Limits | null;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly status: number | null,
    public readonly retryable: boolean,
    public readonly retryAfterMs: number | null = null,
  ) {
    super(message);
  }
}

type FetchLike = typeof fetch;
const LIMITS = Symbol('limits');

function trimSlash(u: string): string {
  return u.replace(/\/+$/, '');
}

function readLimits(h: Headers): Limits | null {
  const n = (x: string) => (h.get(x) === null ? undefined : Number(h.get(x)));
  const l: Limits = {
    remainingRequests: n('x-ratelimit-remaining-requests'), limitRequests: n('x-ratelimit-limit-requests'),
    remainingTokens: n('x-ratelimit-remaining-tokens'), limitTokens: n('x-ratelimit-limit-tokens'),
    resetRequests: h.get('x-ratelimit-reset-requests') ?? undefined, resetTokens: h.get('x-ratelimit-reset-tokens') ?? undefined,
    at: new Date().toISOString(),
  };
  return l.remainingRequests === undefined && l.remainingTokens === undefined ? null : l;
}

/** Never let a key travel back inside an error message. */
const scrub = (s: string) => s.replace(/\b(?:sk|gsk|pk|hf|r8|csk|AIza)[-_]?[A-Za-z0-9_-]{8,}/g, '[key hidden]');

async function request(fetchImpl: FetchLike, url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  let res: Response;
  try {
    res = await fetchImpl(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw new ProviderError(`Network error: ${scrub((err as Error).message)}`, null, true);
  }
  if (res.status >= 300 && res.status < 400) throw new ProviderError('Provider redirected; redirects are not followed', res.status, false);
  if (!res.ok) {
    const text = await res.text();
    let msg = text.slice(0, 300);
    try {
      const j = JSON.parse(text);
      msg = j?.error?.message ?? j?.message ?? j?.error ?? msg;
    } catch {
      /* not json */
    }
    const retryable = res.status === 429 || res.status >= 500;
    const ra = Number(res.headers.get('retry-after'));
    throw new ProviderError(`HTTP ${res.status}: ${scrub(typeof msg === 'string' ? msg : JSON.stringify(msg)).slice(0, 300)}`, res.status, retryable, Number.isFinite(ra) && ra > 0 ? ra * 1000 : null);
  }
  return res;
}

async function call(fetchImpl: FetchLike, url: string, init: RequestInit, timeoutMs: number): Promise<any> {
  const res = await request(fetchImpl, url, init, timeoutMs);
  try {
    const j = await res.json();
    if (j && typeof j === 'object') Object.defineProperty(j, LIMITS, { value: readLimits(res.headers), enumerable: false });
    return j;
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
    case 'cloudflare': {
      const j = await call(fetchImpl, `${base.replace(/\/v1$/, '')}/models/search?per_page=100`, { headers: headers(cfg) }, t);
      return (j.result ?? []).map((m: any) => String(m.name));
    }
    default: {
      // These list models to everyone, so the key itself is checked first.
      const check: Partial<Record<ProviderKind, string>> = {
        pollinations: `${base.replace(/\/v1$/, '')}/account/key`, openrouter: `${base}/key`, huggingface: 'https://huggingface.co/api/whoami-v2',
      };
      const url = check[cfg.kind];
      if (url) await call(fetchImpl, url, { headers: headers(cfg) }, t);
      const j = await call(fetchImpl, `${base}/models`, { headers: headers(cfg) }, t);
      return (Array.isArray(j) ? j : (j.data ?? [])).map((m: any) => String(m.id ?? m.name));
    }
  }
}

export async function complete(cfg: ProviderConfig, req: CompletionRequest, fetchImpl: FetchLike = fetch): Promise<CompletionResult> {
  const base = trimSlash(cfg.baseUrl);
  const t = cfg.timeoutMs ?? 120000;
  const maxTokens = req.maxTokens ?? 1024;
  switch (cfg.kind) {
    case 'anthropic': {
      // Claude 5 models think before answering and that counts towards max_tokens; they refuse temperature.
      const gen5 = /^claude-(opus|sonnet|haiku|fable)-5/.test(req.model);
      const j = await call(
        fetchImpl,
        `${base}/v1/messages`,
        {
          method: 'POST',
          headers: headers(cfg),
          body: JSON.stringify({
            model: req.model,
            max_tokens: gen5 ? maxTokens + 4000 : maxTokens,
            ...(gen5 ? { output_config: { effort: 'low' } } : {}),
            ...(req.system ? { system: req.system } : {}),
            ...(req.temperature !== undefined && !gen5 ? { temperature: req.temperature } : {}),
            messages: req.messages,
          }),
        },
        t,
      );
      if (j.stop_reason === 'refusal') throw new ProviderError('The model declined this request', 200, false);
      const text = (j.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
      return { text, model: j.model ?? req.model, inputTokens: j.usage?.input_tokens ?? 0, outputTokens: j.usage?.output_tokens ?? 0, truncated: j.stop_reason === 'max_tokens', limits: j[LIMITS] };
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
            generationConfig: { maxOutputTokens: maxTokens, ...(req.json ? { responseMimeType: 'application/json' } : {}), ...(req.temperature !== undefined ? { temperature: req.temperature } : {}) },
          }),
        },
        t,
      );
      const parts = j.candidates?.[0]?.content?.parts ?? [];
      return {
        text: parts.map((p: any) => p.text ?? '').join(''),
        model: req.model,
        inputTokens: j.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: (j.usageMetadata?.candidatesTokenCount ?? 0) + (j.usageMetadata?.thoughtsTokenCount ?? 0),
        truncated: j.candidates?.[0]?.finishReason === 'MAX_TOKENS',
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
            ...(req.json ? { format: 'json' } : {}),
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
            ...(['openai', 'groq', 'cerebras'].includes(cfg.kind) ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }),
            ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
            ...(req.json && cfg.kind !== 'openai_compatible' && cfg.kind !== 'cloudflare' ? { response_format: { type: 'json_object' } } : {}),
            ...(['groq', 'cerebras'].includes(cfg.kind) && /gpt-oss/.test(req.model) ? { reasoning_effort: 'low' } : {}),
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
        truncated: j.choices?.[0]?.finish_reason === 'length',
        limits: j[LIMITS],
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
  status?: number | null;
  retryAfterMs?: number | null;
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
        if (!r.text.trim()) throw new ProviderError(r.truncated ? 'The answer was cut off before any text (raise the token limit)' : 'The model returned an empty answer', 200, false);
        attempts.push({ providerId: p.id, model, ok: true });
        return {
          ...r,
          providerId: p.id,
          providerLabel: p.label,
          costUsd: costUsd(r.inputTokens, r.outputTokens, p.priceInputPerM, p.priceOutputPerM),
          attempts,
        };
      } catch (err) {
        const pe = err instanceof ProviderError ? err : null;
        attempts.push({ providerId: p.id, model, ok: false, error: (err as Error).message, status: pe?.status ?? null, retryAfterMs: pe?.retryAfterMs ?? null });
        // A non-retryable auth error means other models on this provider will fail too.
        if (err instanceof ProviderError && (err.status === 401 || err.status === 403)) break;
      }
    }
  }
  throw new AllProvidersFailedError(attempts);
}

// ---------- Images ----------
export interface ImageRequest { model: string; prompt: string; width: number; height: number; seed?: number; transparent?: boolean }
export interface ImageResult { data: Buffer; mime: string; model: string }

function sniff(b: Buffer): string {
  if (b.length > 12 && b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b.length > 12 && b.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  throw new ProviderError('The provider did not return a PNG, JPEG or WebP image', 200, false);
}
const nearest = (w: number, h: number, sizes: [number, number][]) =>
  sizes.reduce((a, b) => (Math.abs(Math.log(b[0] / b[1]) - Math.log(w / h)) < Math.abs(Math.log(a[0] / a[1]) - Math.log(w / h)) ? b : a));

export async function generateImage(cfg: ProviderConfig, req: ImageRequest, fetchImpl: FetchLike = fetch): Promise<ImageResult> {
  const base = trimSlash(cfg.baseUrl);
  const t = cfg.timeoutMs ?? 180000;
  const post = (url: string, body: unknown) => ({ url, init: { method: 'POST', headers: headers(cfg), body: JSON.stringify(body) } as RequestInit });
  const done = (data: Buffer): ImageResult => ({ data, mime: sniff(data), model: req.model });
  const fromB64 = (b64: unknown) => {
    if (typeof b64 !== 'string' || !b64) throw new ProviderError('The provider returned no image', 200, false);
    return done(Buffer.from(b64, 'base64'));
  };
  const multiple = (n: number, m: number, max: number) => Math.min(max, Math.max(256, Math.round(n / m) * m));
  switch (cfg.kind) {
    case 'pollinations': {
      const q = new URLSearchParams({ model: req.model, width: String(req.width), height: String(req.height) });
      if (req.seed !== undefined) q.set('seed', String(req.seed));
      if (req.transparent) q.set('transparent', 'true');
      const res = await request(fetchImpl, `${base.replace(/\/v1$/, '')}/image/${encodeURIComponent(req.prompt)}?${q}`, { headers: headers(cfg) }, t);
      return done(Buffer.from(await res.arrayBuffer()));
    }
    case 'huggingface': {
      const { url, init } = post(`https://router.huggingface.co/hf-inference/models/${req.model}`, { inputs: req.prompt, parameters: { width: multiple(req.width, 64, 1344), height: multiple(req.height, 64, 1344) } });
      const res = await request(fetchImpl, url, init, t);
      return done(Buffer.from(await res.arrayBuffer()));
    }
    case 'cloudflare': {
      const { url, init } = post(`${base.replace(/\/v1$/, '')}/run/${req.model}`, { prompt: req.prompt.slice(0, 2000) });
      const j = await call(fetchImpl, url, init, t);
      return fromB64(j.result?.image);
    }
    case 'gemini': {
      const [w, h] = nearest(req.width, req.height, [[1, 1], [4, 5], [5, 4], [9, 16], [16, 9], [3, 4], [4, 3]]);
      const { url, init } = post(`${base}/v1beta/models/${encodeURIComponent(req.model)}:generateContent`, {
        contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
        generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: `${w}:${h}` } },
      });
      const j = await call(fetchImpl, url, init, t);
      return fromB64((j.candidates?.[0]?.content?.parts ?? []).find((p: any) => p.inlineData)?.inlineData?.data);
    }
    case 'together': {
      const { url, init } = post(`${base}/images/generations`, { model: req.model, prompt: req.prompt, width: multiple(req.width, 16, 1440), height: multiple(req.height, 16, 1440), n: 1, response_format: 'b64_json', ...(req.seed !== undefined ? { seed: req.seed } : {}) });
      const j = await call(fetchImpl, url, init, t);
      return fromB64(j.data?.[0]?.b64_json);
    }
    case 'openai_compatible':
    case 'openai': {
      const [w, h] = nearest(req.width, req.height, [[1024, 1024], [1024, 1536], [1536, 1024]]);
      const { url, init } = post(`${base}/images/generations`, { model: req.model, prompt: req.prompt, size: `${w}x${h}`, n: 1, ...(req.transparent ? { background: 'transparent', output_format: 'png' } : {}) });
      const j = await call(fetchImpl, url, init, t);
      return fromB64(j.data?.[0]?.b64_json);
    }
    default:
      throw new ProviderError(`${PROVIDER_KIND_INFO[cfg.kind].label} cannot create images here`, null, false);
  }
}
