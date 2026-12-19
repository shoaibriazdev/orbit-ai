import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isSocialProvider, sealPlatform, SOCIAL_APP_SETUP, SOCIAL_PROVIDER_INFO, SOCIAL_PROVIDERS } from '@aisos/core';
import { withGlobal } from '@aisos/db';
import { requirePlatformAdmin } from '../lib/auth';
import { notFound } from '../lib/errors';
import { appOf, returnAddresses } from '../lib/oauth';

function mask(v: string | undefined | null): string | null {
  if (!v) return null;
  return v.length <= 8 ? '••••' : `${v.slice(0, 4)}••••${v.slice(-4)}`;
}

const APP_NAMES: Record<string, string> = { youtube: 'Google (YouTube and Business Profile)', facebook: 'Facebook and Instagram' };

export async function platformRoutes(app: FastifyInstance) {
  // Platform OAuth apps (one per social platform, shared by all companies on this installation).
  app.get('/platform/settings', async (req) => {
    requirePlatformAdmin(req);
    const rows = await withGlobal(async (db) => (await db.query("select key, value, secret_enc is not null as has_secret, updated_at from platform_settings")).rows);
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return {
      oauthApps: SOCIAL_PROVIDERS.filter((id) => appOf(id) === id).map((id) => {
        const r = byKey.get(`oauth.${id}`);
        return {
          provider: id,
          name: APP_NAMES[id] ?? SOCIAL_PROVIDER_INFO[id].name,
          setup: SOCIAL_APP_SETUP[id],
          configured: !!(r && r.has_secret && r.value?.clientId),
          clientIdMasked: mask(r?.value?.clientId),
          redirectUris: returnAddresses(id),
          updatedAt: r?.updated_at ?? null,
        };
      }),
      autopilot: { globalStopped: byKey.get('autopilot')?.value?.stopped === true },
    };
  });

  app.put('/platform/oauth-apps/:provider', async (req) => {
    const u = requirePlatformAdmin(req);
    const provider = String((req.params as any).provider);
    if (!isSocialProvider(provider) || appOf(provider) !== provider) throw notFound('Platform');
    const b = z.object({ clientId: z.string().trim().min(1).max(500), clientSecret: z.string().trim().min(1).max(1000) }).parse(req.body);
    await withGlobal(async (db) => {
      await db.query(
        `insert into platform_settings (key, value, secret_enc, updated_at, updated_by) values ($1,$2,$3,now(),$4)
         on conflict (key) do update set value = excluded.value, secret_enc = excluded.secret_enc, updated_at = now(), updated_by = excluded.updated_by`,
        [`oauth.${provider}`, JSON.stringify({ clientId: b.clientId }), sealPlatform(b.clientSecret, `oauth.${provider}`), u.id],
      );
      await db.query('insert into platform_audit_log (actor_id, action, data, ip) values ($1,$2,$3,$4)', [u.id, 'oauth_app.saved', JSON.stringify({ provider }), req.ip]);
    });
    return { ok: true };
  });

  app.post('/platform/oauth-apps/:provider/clear', async (req) => {
    const u = requirePlatformAdmin(req);
    const provider = String((req.params as any).provider);
    if (!isSocialProvider(provider) || appOf(provider) !== provider) throw notFound('Platform');
    await withGlobal(async (db) => {
      await db.query("update platform_settings set value = '{}'::jsonb, secret_enc = null, updated_at = now(), updated_by = $2 where key = $1", [`oauth.${provider}`, u.id]);
      await db.query('insert into platform_audit_log (actor_id, action, data, ip) values ($1,$2,$3,$4)', [u.id, 'oauth_app.cleared', JSON.stringify({ provider }), req.ip]);
    });
    return { ok: true };
  });

  // Global emergency stop: pauses every automatic action for every organization.
  app.post('/platform/autopilot', async (req) => {
    const u = requirePlatformAdmin(req);
    const b = z.object({ stopped: z.boolean() }).parse(req.body);
    await withGlobal(async (db) => {
      await db.query(
        `insert into platform_settings (key, value, updated_at, updated_by) values ('autopilot', $1, now(), $2)
         on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`,
        [JSON.stringify({ stopped: b.stopped }), u.id],
      );
      await db.query('insert into platform_audit_log (actor_id, action, data, ip) values ($1,$2,$3,$4)', [u.id, b.stopped ? 'autopilot.global_stop' : 'autopilot.global_resume', '{}', req.ip]);
    });
    return { ok: true, stopped: b.stopped };
  });
}
