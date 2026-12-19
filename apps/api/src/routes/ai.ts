import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { assertUrlAllowed, openForOrg, sealForOrg, UnsafeUrlError } from '@aisos/core';
import { listModels, PROVIDER_KIND_INFO, PROVIDER_KINDS, type ProviderKind } from '@aisos/ai';
import { withTenant, writeAudit, type Db } from '@aisos/db';
import { AiUnavailableError, companyPrompt, loadCompany, pickFacts, runText, spentByProvider, TASKS } from '@aisos/engine';
import { env } from '../env';
import { badRequest, HttpError, notFound } from '../lib/errors';
import { assertCompany, companyFilter, orgAccess, parseUuid, tenant } from '../lib/tenancy';

/** Clear, stable error codes for "the AI could not be used". */
export function aiError(err: unknown): never {
  if (err instanceof AiUnavailableError) {
    const status = { NO_PROVIDER: 502, AI_FAILED: 502, BUDGET: 502, NEEDS_PAYMENT: 402, LIMIT: 429, PRIVATE_DATA: 422 }[err.code];
    throw new HttpError(status, err.code, err.message.slice(0, 600));
  }
  throw err;
}

function mapProvider(p: any, spent?: number, usedToday?: number) {
  return {
    id: p.id, kind: p.kind, label: p.label, baseUrl: p.base_url, hasApiKey: !!p.api_key_enc, defaultModel: p.default_model,
    fallbackModels: p.fallback_models, priority: p.priority, enabled: p.enabled,
    monthlyBudgetUsd: p.monthly_budget_usd === null ? null : Number(p.monthly_budget_usd),
    priceInputPerM: Number(p.price_input_per_m), priceOutputPerM: Number(p.price_output_per_m),
    tier: p.tier, imageModel: p.image_model, pricePerImage: Number(p.price_per_image), workspaceId: p.workspace_id, dailyRequestLimit: p.daily_request_limit,
    cooldownUntil: p.cooldown_until && new Date(p.cooldown_until) > new Date() ? p.cooldown_until : null, limits: p.last_limits, models: p.models,
    spentThisMonthUsd: spent ?? null, requestsToday: usedToday ?? null, archived: !!p.archived_at,
    lastTest: p.last_test_at ? { at: p.last_test_at, ok: p.last_test_ok, message: p.last_test_message } : null,
  };
}

async function checkUrl(kind: ProviderKind, baseUrl: string) {
  try {
    await assertUrlAllowed(baseUrl, { allowPrivate: env().allowPrivateAiEndpoints });
  } catch (err) {
    if (err instanceof UnsafeUrlError) {
      throw badRequest(
        kind === 'ollama' || kind === 'openai_compatible' ? `${err.message}. Local endpoints need AI_ALLOW_PRIVATE_ENDPOINTS=true on the server.` : err.message,
        'UNSAFE_URL',
      );
    }
    throw badRequest('Could not resolve the endpoint host', 'UNSAFE_URL');
  }
}

async function orgDek(db: Db, orgId: string): Promise<string> {
  return (await db.query('select dek_wrapped from orgs where id = $1', [orgId])).rows[0].dek_wrapped;
}

const providerBody = z.object({
  kind: z.enum(PROVIDER_KINDS),
  label: z.string().trim().min(1).max(80),
  baseUrl: z.string().trim().max(300).optional(),
  apiKey: z.string().trim().min(1).max(500).optional(),
  defaultModel: z.string().trim().min(1).max(160),
  fallbackModels: z.array(z.string().trim().min(1).max(160)).max(5).default([]),
  priority: z.number().int().min(1).max(1000).default(100),
  enabled: z.boolean().default(true),
  monthlyBudgetUsd: z.number().min(0).max(1_000_000).nullable().default(null),
  priceInputPerM: z.number().min(0).max(10_000).default(0),
  priceOutputPerM: z.number().min(0).max(10_000).default(0),
  tier: z.enum(['free_quota', 'paid', 'local']).optional(),
  imageModel: z.string().trim().max(160).nullable().optional(),
  pricePerImage: z.number().min(0).max(1000).default(0),
  workspaceId: z.string().uuid().nullable().default(null),
  dailyRequestLimit: z.number().int().min(1).max(1_000_000).nullable().default(null),
});

export async function aiRoutes(app: FastifyInstance) {
  app.get('/ai/provider-kinds', async () => ({ kinds: PROVIDER_KINDS.map((k) => PROVIDER_KIND_INFO[k]), tasks: Object.entries(TASKS).map(([id, label]) => ({ id, label })) }));

  app.get('/orgs/:orgId/ai/providers', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.use');
    return tenant(ctx, async (db) => {
      const spent = await spentByProvider(db);
      const r = await db.query(
        `select p.*, (select count(*) from ai_usage u where u.provider_id = p.id and u.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc')::int used_today
           from ai_providers p where archived_at is null and ($1::uuid[] is null or workspace_id is null or workspace_id = any($1)) order by priority, created_at`,
        [ctx.workspaceIds],
      );
      return { providers: r.rows.map((p) => mapProvider(p, spent.get(p.id) ?? 0, p.used_today)) };
    });
  });

  app.post('/orgs/:orgId/ai/providers', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.configure');
    const b = providerBody.parse(req.body);
    const info = PROVIDER_KIND_INFO[b.kind];
    const baseUrl = b.baseUrl || info.defaultBaseUrl;
    if (!baseUrl) throw badRequest('Base URL is required for this provider');
    if (baseUrl.includes('ACCOUNT_ID')) throw badRequest('Replace ACCOUNT_ID in the base URL with your account ID');
    await checkUrl(b.kind, baseUrl);
    if (info.needsKey && !b.apiKey) throw badRequest(`${info.label} needs an API key`);
    const id = randomUUID();
    const row = await tenant(ctx, async (db) => {
      if (b.workspaceId) await companyExists(db, b.workspaceId);
      const enc = b.apiKey ? sealForOrg(await orgDek(db, ctx.orgId), b.apiKey, `ai_provider:${id}`) : null;
      const r = await db.query(
        `insert into ai_providers (id, org_id, kind, label, base_url, api_key_enc, default_model, fallback_models, priority, enabled,
           monthly_budget_usd, price_input_per_m, price_output_per_m, tier, image_model, price_per_image, workspace_id, daily_request_limit)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) returning *`,
        [id, ctx.orgId, b.kind, b.label, baseUrl, enc, b.defaultModel, b.fallbackModels, b.priority, b.enabled, b.monthlyBudgetUsd, b.priceInputPerM, b.priceOutputPerM,
          b.tier ?? info.defaultTier, b.imageModel === undefined ? info.imageModel : b.imageModel || null, b.pricePerImage, b.workspaceId, b.dailyRequestLimit],
      );
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'ai_provider.created', targetType: 'ai_provider', targetId: id, data: { kind: b.kind, label: b.label, hasKey: !!b.apiKey, tier: b.tier ?? info.defaultTier }, ip: req.ip });
      return r.rows[0];
    });
    return { provider: mapProvider(row) };
  });

  app.patch('/orgs/:orgId/ai/providers/:id', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.configure');
    const id = parseUuid((req.params as any).id, 'AI provider');
    // .partial() keeps defaults, so a field counts as sent only when it is in the body.
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const b = providerBody.omit({ kind: true }).partial().extend({ clearApiKey: z.boolean().optional(), archived: z.boolean().optional() }).parse(raw) as Record<string, any>;
    const cols: Record<string, string> = {
      label: 'label', defaultModel: 'default_model', fallbackModels: 'fallback_models', priority: 'priority', enabled: 'enabled', monthlyBudgetUsd: 'monthly_budget_usd',
      priceInputPerM: 'price_input_per_m', priceOutputPerM: 'price_output_per_m', tier: 'tier', imageModel: 'image_model', pricePerImage: 'price_per_image',
      workspaceId: 'workspace_id', dailyRequestLimit: 'daily_request_limit',
    };
    const row = await tenant(ctx, async (db) => {
      const cur = (await db.query('select * from ai_providers where id = $1', [id])).rows[0];
      if (!cur) throw notFound('AI provider');
      if (b.workspaceId && 'workspaceId' in raw) await companyExists(db, b.workspaceId);
      const vals: unknown[] = [id];
      const sets: string[] = [];
      const set = (col: string, v: unknown) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
      for (const [k, col] of Object.entries(cols)) if (k in raw) set(col, k === 'imageModel' ? b[k] || null : b[k]);
      if (b.baseUrl && b.baseUrl !== cur.base_url) {
        await checkUrl(cur.kind, b.baseUrl);
        // A saved key must never follow the address to another server.
        if (new URL(b.baseUrl).origin !== new URL(cur.base_url).origin && cur.api_key_enc && !b.apiKey) throw badRequest('Enter the API key again when you change the server address');
        set('base_url', b.baseUrl);
      }
      if (b.apiKey) { set('api_key_enc', sealForOrg(await orgDek(db, ctx.orgId), b.apiKey, `ai_provider:${id}`)); set('cooldown_until', null); }
      else if (b.clearApiKey) set('api_key_enc', null);
      if (b.archived !== undefined) {
        set('archived_at', b.archived ? new Date() : null);
        if (b.archived) { if (!('enabled' in raw)) set('enabled', false); if (!b.clearApiKey && !b.apiKey) set('api_key_enc', null); } // removing a provider also wipes its key
      }
      if (!sets.length) return cur;
      const r = await db.query(`update ai_providers set ${sets.join(', ')}, updated_at = now() where id = $1 returning *`, vals);
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: b.archived ? 'ai_provider.removed' : 'ai_provider.updated', targetType: 'ai_provider', targetId: id, data: { keyChanged: !!b.apiKey || !!b.clearApiKey || !!b.archived, fields: Object.keys(raw).filter((k) => k !== 'apiKey') }, ip: req.ip });
      return r.rows[0];
    });
    return { provider: mapProvider(row) };
  });

  // Real connection test: calls the provider with the stored key and keeps its model list.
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
      models = (await listModels({ kind: p.row.kind, baseUrl: p.row.base_url, apiKey: p.key })).slice(0, 500);
      ok = true;
      const missing = models.length > 0 && !models.includes(p.row.default_model);
      message = `Connected. ${models.length} model(s) available.${missing ? ` Warning: default model "${p.row.default_model}" was not in the list.` : ''}`;
    } catch (err) {
      message = (err as Error).message.slice(0, 300);
    }
    await withTenant(ctx.orgId, async (db) => {
      await db.query(
        'update ai_providers set last_test_at = now(), last_test_ok = $2, last_test_message = $3, models = case when $2 then $4::jsonb else models end, cooldown_until = case when $2 then null else cooldown_until end where id = $1',
        [id, ok, message, JSON.stringify(models)],
      );
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'ai_provider.tested', targetType: 'ai_provider', targetId: id, data: { ok }, ip: req.ip });
    });
    return { ok, message, models };
  });

  // --- Free mode, total budget and which provider does which task ---
  app.get('/orgs/:orgId/ai/settings', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.use');
    return tenant(ctx, async (db) => {
      const org = (await db.query('select free_mode, monthly_ai_budget_usd::float budget from orgs where id = $1', [ctx.orgId])).rows[0];
      const routes = (await db.query('select workspace_id, task, provider_id, model from ai_task_routes where provider_id is not null and ($1::uuid[] is null or workspace_id is null or workspace_id = any($1))', [ctx.workspaceIds])).rows;
      return { freeMode: org.free_mode, monthlyBudgetUsd: org.budget, routes: routes.map((r) => ({ workspaceId: r.workspace_id, task: r.task, providerId: r.provider_id, model: r.model })) };
    });
  });

  app.patch('/orgs/:orgId/ai/settings', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.configure');
    const b = z.object({
      freeMode: z.boolean().optional(),
      monthlyBudgetUsd: z.number().min(0).max(1_000_000).nullable().optional(),
      route: z.object({ workspaceId: z.string().uuid().nullable().default(null), task: z.string().refine((t) => t in TASKS, 'Unknown task'), providerId: z.string().uuid().nullable(), model: z.string().trim().max(160).nullable().default(null) }).optional(),
    }).parse(req.body);
    await tenant(ctx, async (db) => {
      if (b.freeMode !== undefined) await db.query('update orgs set free_mode = $2 where id = $1', [ctx.orgId, b.freeMode]);
      if (b.monthlyBudgetUsd !== undefined) await db.query('update orgs set monthly_ai_budget_usd = $2 where id = $1', [ctx.orgId, b.monthlyBudgetUsd]);
      if (b.route) {
        const r = b.route;
        if (r.workspaceId) await companyExists(db, r.workspaceId);
        if (r.providerId && !(await db.query('select 1 from ai_providers where id = $1 and archived_at is null', [r.providerId])).rowCount) throw notFound('AI provider');
        const u = await db.query('update ai_task_routes set provider_id = $3, model = $4, updated_at = now() where task = $1 and workspace_id is not distinct from $2::uuid', [r.task, r.workspaceId, r.providerId, r.model]);
        if (!u.rowCount) await db.query('insert into ai_task_routes (org_id, workspace_id, task, provider_id, model) values ($1,$2,$3,$4,$5)', [ctx.orgId, r.workspaceId, r.task, r.providerId, r.model]);
      }
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'ai.settings_changed', targetType: 'org', targetId: ctx.orgId, data: b, ip: req.ip });
    });
    return { ok: true };
  });

  // Generation through the fallback router, with free mode, limits, budgets and usage metering.
  app.post('/orgs/:orgId/ai/complete', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.use');
    const b = z
      .object({
        prompt: z.string().trim().min(1).max(20000),
        system: z.string().max(10000).optional(),
        workspaceId: z.string().uuid().optional(),
        providerId: z.string().uuid().optional(),
        model: z.string().trim().max(160).optional(),
        maxTokens: z.number().int().min(16).max(8192).default(800),
        purpose: z.string().max(60).default('playground'),
        useCompanyContext: z.boolean().default(false),
      })
      .parse(req.body);
    let grounding: { brand: boolean; facts: number } | null = null;
    let system = b.system;
    if (b.workspaceId) {
      const id = assertCompany(ctx, b.workspaceId);
      const c = await tenant(ctx, (db) => loadCompany(db, id));
      if (!c) throw notFound('Company');
      if (b.useCompanyContext) {
        grounding = { brand: !!(c.brand && (c.brand.description || c.brand.voice || c.brand.tagline)), facts: pickFacts(c.facts, b.prompt).length };
        system = companyPrompt(c, b.prompt, b.system);
      }
    }
    const r = await runText({ orgId: ctx.orgId, workspaceId: b.workspaceId, actorId: ctx.user.id, task: 'assistant', purpose: b.purpose, providerId: b.providerId, model: b.model }, { system, prompt: b.prompt, maxTokens: b.maxTokens }).catch(aiError);
    return { grounding, ...r };
  });

  app.get('/orgs/:orgId/ai/usage', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'ai.use');
    const { days, workspaceId } = z.object({ days: z.coerce.number().int().min(1).max(365).default(30), workspaceId: z.string().uuid().optional() }).parse(req.query);
    const only = companyFilter(ctx, workspaceId);
    return tenant(ctx, async (db) => {
      const byModel = await db.query(
        `select u.provider_id, p.label, u.model, count(*) filter (where u.ok)::int calls, count(*) filter (where not u.ok)::int failures,
                sum(u.input_tokens)::float input_tokens, sum(u.output_tokens)::float output_tokens, sum(u.images)::int images, sum(u.cost_usd)::float cost_usd
           from ai_usage u left join ai_providers p on p.id = u.provider_id
          where u.created_at >= now() - make_interval(days => $1) and ($2::uuid[] is null or u.workspace_id = any($2)) group by 1,2,3 order by cost_usd desc nulls last, calls desc`,
        [days, only],
      );
      const byDay = await db.query(
        `select to_char(created_at, 'YYYY-MM-DD') as day, sum(input_tokens + output_tokens)::float tokens, sum(cost_usd)::float "costUsd"
           from ai_usage where created_at >= now() - make_interval(days => $1) and ($2::uuid[] is null or workspace_id = any($2)) group by 1 order by 1`,
        [days, only],
      );
      return { byModel: byModel.rows, byDay: byDay.rows };
    });
  });
}

async function companyExists(db: Db, id: string) {
  if (!(await db.query('select 1 from workspaces where id = $1', [id])).rowCount) throw notFound('Company');
}
