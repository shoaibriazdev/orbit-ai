import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { assertUrlAllowed, openForOrg, sealForOrg, UnsafeUrlError } from '@aisos/core';
import {
  AllProvidersFailedError,
  completeWithFallback,
  listModels,
  PROVIDER_KIND_INFO,
  PROVIDER_KINDS,
  type ProviderKind,
  type RoutedProvider,
} from '@aisos/ai';
import { withTenant, writeAudit, type Db } from '@aisos/db';
import { env } from '../env';
import { badRequest, HttpError, notFound } from '../lib/errors';
import { getWorkspace, orgAccess, parseUuid, tenant } from '../lib/tenancy';

function mapProvider(p: any, spentThisMonth?: number) {
  return {
    id: p.id, kind: p.kind, label: p.label, baseUrl: p.base_url, hasApiKey: !!p.api_key_enc, defaultModel: p.default_model,
    fallbackModels: p.fallback_models, priority: p.priority, enabled: p.enabled,
    monthlyBudgetUsd: p.monthly_budget_usd === null ? null : Number(p.monthly_budget_usd),
    priceInputPerM: Number(p.price_input_per_m), priceOutputPerM: Number(p.price_output_per_m),
    spentThisMonthUsd: spentThisMonth ?? null,
    lastTest: p.last_test_at ? { at: p.last_test_at, ok: p.last_test_ok, message: p.last_test_message } : null,
  };
}

async function checkUrl(kind: ProviderKind, baseUrl: string) {
  try {
    await assertUrlAllowed(baseUrl, { allowPrivate: env().allowPrivateAiEndpoints });
  } catch (err) {
    if (err instanceof UnsafeUrlError) {
      throw badRequest(
        kind === 'ollama' || kind === 'openai_compatible'
          ? `${err.message}. Local endpoints need AI_ALLOW_PRIVATE_ENDPOINTS=true on the server.`
          : err.message,
        'UNSAFE_URL',
      );
    }
    throw badRequest('Could not resolve the endpoint host', 'UNSAFE_URL');
  }
}

async function orgDek(db: Db, orgId: string): Promise<string> {
  return (await db.query('select dek_wrapped from orgs where id = $1', [orgId])).rows[0].dek_wrapped;
}

async function spentByProvider(db: Db): Promise<Map<string, number>> {
  const r = await db.query("select provider_id, coalesce(sum(cost_usd),0) s from ai_usage where created_at >= date_trunc('month', now()) group by provider_id");
  return new Map(r.rows.map((x) => [x.provider_id, Number(x.s)]));
}

/** System prompt grounded ONLY in the company's brand profile and verified knowledge items. */
export function buildCompanySystemPrompt(ws: any, brand: any, facts: { kind: string; title: string; content: string }[], extra?: string): string {
  const parts = [
    `You are the marketing assistant for the company "${ws.name}"${ws.industry ? ` (${ws.industry})` : ''}${ws.country ? `, based in ${ws.country}` : ''}.`,
    ws.website ? `Website: ${ws.website}` : '',
    brand?.description ? `What the company does: ${brand.description}` : '',
    brand?.voice ? `Voice and tone: ${brand.voice}` : '',
    brand?.audience ? `Audience: ${brand.audience}` : '',
    brand?.do_say?.length ? `Always: ${brand.do_say.join('; ')}` : '',
    brand?.dont_say?.length ? `Never say: ${brand.dont_say.join('; ')}` : '',
    facts.length
      ? `Verified company facts (the ONLY facts you may state about prices, services, policies, locations or contact details):\n${facts.map((f) => `- [${f.kind}] ${f.title}: ${f.content}`).join('\n')}`
      : 'No verified company facts are available.',
    'Rules: Never invent prices, offers, guarantees, statistics, reviews or contact details. If a needed fact is not in the verified list, say it must be confirmed and use a placeholder like [PRICE TO CONFIRM]. Reply in the language the user writes in (English, Urdu or Roman Urdu).',
    extra ?? '',
  ];
  return parts.filter(Boolean).join('\n\n');
}

const providerBody = z.object({
  kind: z.enum(PROVIDER_KINDS),
  label: z.string().trim().min(1).max(80),
  baseUrl: z.string().trim().max(300).optional(),
  apiKey: z.string().trim().min(1).max(500).optional(),
  defaultModel: z.string().trim().min(1).max(120),
  fallbackModels: z.array(z.string().trim().min(1).max(120)).max(5).default([]),
  priority: z.number().int().min(1).max(1000).default(100),
  enabled: z.boolean().default(true),
  monthlyBudgetUsd: z.number().min(0).max(1_000_000).nullable().default(null),
  priceInputPerM: z.number().min(0).max(10_000).default(0),
  priceOutputPerM: z.number().min(0).max(10_000).default(0),
});

export async function aiRoutes(app: FastifyInstance) {
  app.get('/ai/provider-kinds', async () => ({ kinds: PROVIDER_KINDS.map((k) => PROVIDER_KIND_INFO[k]) }));

  app.get('/orgs/:orgId/ai/providers', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.use');
    return tenant(ctx, async (db) => {
      const spent = await spentByProvider(db);
      const r = await db.query('select * from ai_providers order by priority, created_at');
      return { providers: r.rows.map((p) => mapProvider(p, spent.get(p.id) ?? 0)) };
    });
  });

  app.post('/orgs/:orgId/ai/providers', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.configure');
    const b = providerBody.parse(req.body);
    const info = PROVIDER_KIND_INFO[b.kind];
    const baseUrl = b.baseUrl || info.defaultBaseUrl;
    if (!baseUrl) throw badRequest('Base URL is required for this provider');
    await checkUrl(b.kind, baseUrl);
    if (info.needsKey && !b.apiKey) throw badRequest(`${info.label} needs an API key`);
    const id = randomUUID();
    const row = await tenant(ctx, async (db) => {
      const enc = b.apiKey ? sealForOrg(await orgDek(db, ctx.orgId), b.apiKey, `ai_provider:${id}`) : null;
      const r = await db.query(
        `insert into ai_providers (id, org_id, kind, label, base_url, api_key_enc, default_model, fallback_models, priority, enabled,
           monthly_budget_usd, price_input_per_m, price_output_per_m)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning *`,
        [id, ctx.orgId, b.kind, b.label, baseUrl, enc, b.defaultModel, b.fallbackModels, b.priority, b.enabled, b.monthlyBudgetUsd, b.priceInputPerM, b.priceOutputPerM],
      );
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'ai_provider.created', targetType: 'ai_provider', targetId: id, data: { kind: b.kind, label: b.label, hasKey: !!b.apiKey }, ip: req.ip });
      return r.rows[0];
    });
    return { provider: mapProvider(row) };
  });

  app.patch('/orgs/:orgId/ai/providers/:id', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.configure');
    const id = parseUuid((req.params as any).id, 'AI provider');
    const b = providerBody.omit({ kind: true }).partial().extend({ clearApiKey: z.boolean().optional() }).parse(req.body);
    const row = await tenant(ctx, async (db) => {
      const cur = (await db.query('select * from ai_providers where id = $1', [id])).rows[0];
      if (!cur) throw notFound('AI provider');
      const baseUrl = b.baseUrl || cur.base_url;
      if (b.baseUrl) await checkUrl(cur.kind, baseUrl);
      let enc = cur.api_key_enc;
      if (b.apiKey) enc = sealForOrg(await orgDek(db, ctx.orgId), b.apiKey, `ai_provider:${id}`);
      else if (b.clearApiKey) enc = null;
      const r = await db.query(
        `update ai_providers set label = coalesce($2, label), base_url = $3, api_key_enc = $4, default_model = coalesce($5, default_model),
           fallback_models = coalesce($6, fallback_models), priority = coalesce($7, priority), enabled = coalesce($8, enabled),
           monthly_budget_usd = case when $9::boolean then $10 else monthly_budget_usd end,
           price_input_per_m = coalesce($11, price_input_per_m), price_output_per_m = coalesce($12, price_output_per_m), updated_at = now()
         where id = $1 returning *`,
        [id, b.label ?? null, baseUrl, enc, b.defaultModel ?? null, b.fallbackModels ?? null, b.priority ?? null, b.enabled ?? null,
          b.monthlyBudgetUsd !== undefined, b.monthlyBudgetUsd ?? null, b.priceInputPerM ?? null, b.priceOutputPerM ?? null],
      );
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'ai_provider.updated', targetType: 'ai_provider', targetId: id, data: { keyChanged: !!b.apiKey || !!b.clearApiKey, enabled: b.enabled ?? null }, ip: req.ip });
      return r.rows[0];
    });
    return { provider: mapProvider(row) };
  });

  // Real connection test: calls the provider's model-list endpoint with the stored key.
  app.post('/orgs/:orgId/ai/providers/:id/test', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.configure');
    const id = parseUuid((req.params as any).id, 'AI provider');
    const p = await tenant(ctx, async (db) => {
      const row = (await db.query('select * from ai_providers where id = $1', [id])).rows[0];
      if (!row) throw notFound('AI provider');
      const key = row.api_key_enc ? openForOrg(await orgDek(db, ctx.orgId), row.api_key_enc, `ai_provider:${id}`) : null;
      return { row, key };
    });
    await checkUrl(p.row.kind, p.row.base_url);
    let ok = false;
    let message = '';
    let models: string[] = [];
    try {
      models = await listModels({ kind: p.row.kind, baseUrl: p.row.base_url, apiKey: p.key });
      ok = true;
      const hasDefault = models.length === 0 || models.includes(p.row.default_model);
      message = `Connected. ${models.length} model(s) available.${hasDefault ? '' : ` Warning: default model "${p.row.default_model}" was not in the list.`}`;
    } catch (err) {
      message = (err as Error).message.slice(0, 300);
    }
    await withTenant(ctx.orgId, async (db) => {
      await db.query('update ai_providers set last_test_at = now(), last_test_ok = $2, last_test_message = $3 where id = $1', [id, ok, message]);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'ai_provider.tested', targetType: 'ai_provider', targetId: id, data: { ok }, ip: req.ip });
    });
    return { ok, message, models: models.slice(0, 100) };
  });

  // Generation through the fallback router, with budget enforcement and usage metering.
  app.post('/orgs/:orgId/ai/complete', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.use');
    const b = z
      .object({
        prompt: z.string().trim().min(1).max(20000),
        system: z.string().max(10000).optional(),
        workspaceId: z.string().uuid().optional(),
        providerId: z.string().uuid().optional(),
        maxTokens: z.number().int().min(16).max(8192).default(800),
        purpose: z.string().max(60).default('playground'),
        useCompanyContext: z.boolean().default(false),
      })
      .parse(req.body);
    let grounding: { brand: boolean; facts: number } | null = null;
    let system = b.system;
    const routed = await tenant(ctx, async (db) => {
      if (b.workspaceId) {
        const ws = await getWorkspace(db, b.workspaceId);
        if (b.useCompanyContext) {
          const brand = (await db.query('select * from brand_profiles where workspace_id = $1', [ws.id])).rows[0];
          const facts = (
            await db.query("select kind, title, content from kb_items where workspace_id = $1 and verified and status = 'active' order by kind, title limit 80", [ws.id])
          ).rows;
          grounding = { brand: !!(brand && (brand.description || brand.voice || brand.tagline)), facts: facts.length };
          system = buildCompanySystemPrompt(ws, brand, facts, b.system);
        }
      }
      const dek = await orgDek(db, ctx.orgId);
      const spent = await spentByProvider(db);
      const rows = (
        await db.query('select * from ai_providers where enabled and ($1::uuid is null or id = $1) order by priority, created_at', [b.providerId ?? null])
      ).rows;
      return rows.map<RoutedProvider>((p) => {
        const budget = p.monthly_budget_usd === null ? null : Number(p.monthly_budget_usd);
        const used = spent.get(p.id) ?? 0;
        return {
          id: p.id,
          label: p.label,
          config: { kind: p.kind, baseUrl: p.base_url, apiKey: p.api_key_enc ? openForOrg(dek, p.api_key_enc, `ai_provider:${p.id}`) : null },
          models: [p.default_model, ...p.fallback_models],
          priceInputPerM: Number(p.price_input_per_m),
          priceOutputPerM: Number(p.price_output_per_m),
          skipReason: budget !== null && used >= budget ? `monthly budget of $${budget.toFixed(2)} reached` : null,
        };
      });
    });
    for (const p of routed) if (!p.skipReason) await checkUrl(p.config.kind, p.config.baseUrl);
    try {
      const r = await completeWithFallback(routed, { system, messages: [{ role: 'user', content: b.prompt }], maxTokens: b.maxTokens });
      await withTenant(ctx.orgId, (db) =>
        db.query(
          `insert into ai_usage (org_id, workspace_id, provider_id, model, purpose, input_tokens, output_tokens, cost_usd, ok, actor_id)
           values ($1,$2,$3,$4,$5,$6,$7,$8,true,$9)`,
          [ctx.orgId, b.workspaceId ?? null, r.providerId, r.model, b.purpose, r.inputTokens, r.outputTokens, r.costUsd, ctx.user.id],
        ),
      );
      return { grounding, text: r.text, providerId: r.providerId, provider: r.providerLabel, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costUsd: r.costUsd, attempts: r.attempts };
    } catch (err) {
      if (err instanceof AllProvidersFailedError) {
        await withTenant(ctx.orgId, async (db) => {
          for (const a of err.attempts.filter((x) => x.error)) {
            await db.query(
              `insert into ai_usage (org_id, workspace_id, provider_id, model, purpose, ok, error, actor_id) values ($1,$2,$3,$4,$5,false,$6,$7)`,
              [ctx.orgId, b.workspaceId ?? null, a.providerId, a.model, b.purpose, (a.error ?? '').slice(0, 300), ctx.user.id],
            );
          }
        });
        throw new HttpError(502, routed.length === 0 ? 'NO_PROVIDER' : 'AI_FAILED', err.message.slice(0, 600));
      }
      throw err;
    }
  });

  app.get('/orgs/:orgId/ai/usage', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.use');
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }).parse(req.query);
    return tenant(ctx, async (db) => {
      const byModel = await db.query(
        `select u.provider_id, p.label, u.model, count(*) filter (where u.ok) calls, count(*) filter (where not u.ok) failures,
                sum(u.input_tokens) input_tokens, sum(u.output_tokens) output_tokens, sum(u.cost_usd) cost_usd
           from ai_usage u left join ai_providers p on p.id = u.provider_id
          where u.created_at >= now() - make_interval(days => $1) group by 1,2,3 order by cost_usd desc nulls last`,
        [days],
      );
      const byDay = await db.query(
        `select date_trunc('day', created_at)::date as day, sum(input_tokens + output_tokens) tokens, sum(cost_usd) cost_usd
           from ai_usage where created_at >= now() - make_interval(days => $1) group by 1 order by 1`,
        [days],
      );
      return {
        byModel: byModel.rows.map((r) => ({ ...r, calls: Number(r.calls), failures: Number(r.failures), input_tokens: Number(r.input_tokens), output_tokens: Number(r.output_tokens), cost_usd: Number(r.cost_usd) })),
        byDay: byDay.rows.map((r) => ({ day: r.day, tokens: Number(r.tokens), costUsd: Number(r.cost_usd) })),
      };
    });
  });
}
