import type { FastifyInstance } from 'fastify';
import { isSocialProvider, SOCIAL_PROVIDER_INFO, SOCIAL_PROVIDERS } from '@aisos/core';
import { withGlobal, writeAudit } from '@aisos/db';
import { HttpError, notFound } from '../lib/errors';
import { getWorkspace, orgAccess, parseUuid, tenant } from '../lib/tenancy';

function mapAccount(a: any) {
  return {
    id: a.id, provider: a.provider, externalId: a.external_id, displayName: a.display_name, scopes: a.scopes,
    expiresAt: a.expires_at, capabilities: a.capabilities, status: a.status, statusMessage: a.status_message,
    createdAt: a.created_at, updatedAt: a.updated_at,
  };
}

export async function socialRoutes(app: FastifyInstance) {
  // Per-company view: platform catalogue, whether the platform OAuth app is configured, and connected accounts.
  app.get('/orgs/:orgId/workspaces/:wsId/social', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'workspace.read');
    const configured = await withGlobal(async (db) => {
      const r = await db.query("select key from platform_settings where key like 'oauth.%' and secret_enc is not null and (value->>'clientId') is not null");
      return new Set(r.rows.map((x) => String(x.key).slice('oauth.'.length)));
    });
    return tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const accounts = (await db.query('select * from social_accounts where workspace_id = $1 order by created_at', [ws.id])).rows;
      return {
        providers: SOCIAL_PROVIDERS.map((id) => ({
          ...SOCIAL_PROVIDER_INFO[id],
          platformAppConfigured: configured.has(id),
          accounts: accounts.filter((a) => a.provider === id).map(mapAccount),
        })),
      };
    });
  });

  // OAuth connect flows are added per platform (YouTube = Milestone 2). Until then this is an explicit 501.
  app.post('/orgs/:orgId/workspaces/:wsId/social/:provider/connect', async (req) => {
    await orgAccess(req, (req.params as any).orgId, 'social.manage');
    const provider = String((req.params as any).provider);
    if (!isSocialProvider(provider)) throw notFound('Platform');
    const info = SOCIAL_PROVIDER_INFO[provider];
    throw new HttpError(501, 'NOT_IMPLEMENTED', `${info.name} connection is not built yet (planned in ${info.milestone})`);
  });

  // Disconnect: tokens are wiped (not just hidden); the account row stays for history.
  app.post('/orgs/:orgId/workspaces/:wsId/social/accounts/:accountId/disconnect', async (req) => {
    const ctx = await orgAccess(req, (req.params as any).orgId, 'social.manage');
    return tenant(ctx, async (db) => {
      const ws = await getWorkspace(db, (req.params as any).wsId);
      const id = parseUuid((req.params as any).accountId, 'Account');
      const r = await db.query(
        `update social_accounts set status = 'disconnected', token_enc = null, refresh_enc = null, expires_at = null,
           status_message = 'Disconnected by user', updated_at = now() where id = $1 and workspace_id = $2 returning *`,
        [id, ws.id],
      );
      if (!r.rows[0]) throw notFound('Account');
      await writeAudit(db, { orgId: ctx.orgId, actorType: 'user', actorId: ctx.user.id, action: 'social.disconnected', targetType: 'social_account', targetId: id, data: { provider: r.rows[0].provider }, ip: req.ip });
      return { account: mapAccount(r.rows[0]) };
    });
  });
}
