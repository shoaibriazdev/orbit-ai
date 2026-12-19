import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { newWrappedDek } from '@aisos/core';
import { closePool } from '@aisos/db';
import { assertAutopilotAllowed, AutopilotStoppedError } from '../src/guards';
import { tokenRefreshScan } from '../src/jobs';

let admin: pg.Client;
const orgId = randomUUID();
let accountId = '';

beforeAll(async () => {
  const u = new URL(process.env.DATABASE_ADMIN_URL!);
  u.pathname = '/aisos_test';
  admin = new pg.Client({ connectionString: u.toString() });
  await admin.connect();
  await admin.query('insert into orgs (id, name, dek_wrapped) values ($1, $2, $3)', [orgId, 'Worker Test Org', newWrappedDek()]);
  const ws = (await admin.query("insert into workspaces (org_id, name) values ($1, 'W') returning id", [orgId])).rows[0].id;
  accountId = (
    await admin.query(
      `insert into social_accounts (org_id, workspace_id, provider, external_id, token_enc, expires_at)
       values ($1,$2,'facebook','p1','v1:a:b:c', now() + interval '10 minutes') returning id`,
      [orgId, ws],
    )
  ).rows[0].id;
});

afterAll(async () => {
  await admin.end();
  await closePool();
});

describe('worker', () => {
  it('kill switch blocks side effects at org and platform level', async () => {
    await expect(assertAutopilotAllowed(orgId)).resolves.toBeUndefined();
    await admin.query('update orgs set autopilot_stopped = true where id = $1', [orgId]);
    await expect(assertAutopilotAllowed(orgId)).rejects.toBeInstanceOf(AutopilotStoppedError);
    await admin.query('update orgs set autopilot_stopped = false where id = $1', [orgId]);
    await admin.query(`insert into platform_settings (key, value) values ('autopilot', '{"stopped":true}') on conflict (key) do update set value = excluded.value`);
    await expect(assertAutopilotAllowed(orgId)).rejects.toThrow(/whole platform/);
    await admin.query(`update platform_settings set value = '{"stopped":false}' where key = 'autopilot'`);
  });

  it('keeps a login that cannot be renewed until it runs out, then asks for a new one', async () => {
    const account = async () => (await admin.query('select status, token_enc from social_accounts where id = $1', [accountId])).rows[0];
    await tokenRefreshScan(); // 10 minutes left
    expect((await account()).status).toBe('connected');
    await admin.query("update social_accounts set expires_at = now() - interval '1 minute' where id = $1", [accountId]);
    const r = await tokenRefreshScan();
    expect(r.markedReconnect).toBeGreaterThanOrEqual(1);
    expect(await account()).toEqual({ status: 'needs_reconnect', token_enc: null });
    const audit = (await admin.query("select action from audit_log where org_id = $1 and action = 'social.needs_reconnect'", [orgId])).rows;
    expect(audit).toHaveLength(1);
  });
});
