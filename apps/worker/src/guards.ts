import { withGlobal, withTenant } from '@aisos/db';

export class AutopilotStoppedError extends Error {
  constructor(scope: 'global' | 'org') {
    super(scope === 'global' ? 'Emergency stop is active for the whole platform' : 'Emergency stop is active for this organization');
  }
}

/**
 * Every job that performs an external side effect (publish, reply, spend) must call this
 * immediately before the external call. Jobs that hit the stop are paused, not failed.
 */
export async function assertAutopilotAllowed(orgId: string): Promise<void> {
  const global = await withGlobal(async (db) => (await db.query("select value from platform_settings where key = 'autopilot'")).rows[0]?.value);
  if (global?.stopped === true) throw new AutopilotStoppedError('global');
  const org = await withTenant(orgId, async (db) => (await db.query('select autopilot_stopped from orgs where id = $1', [orgId])).rows[0]);
  if (!org || org.autopilot_stopped) throw new AutopilotStoppedError('org');
}
