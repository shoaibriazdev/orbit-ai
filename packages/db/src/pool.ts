import pg from 'pg';

export type Db = pg.PoolClient;

let pool: pg.Pool | undefined;

export function getPool(): pg.Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is not set');
    pool = new pg.Pool({ connectionString, max: Number(process.env.DATABASE_POOL_MAX ?? 10) });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    const p = pool;
    pool = undefined;
    await p.end();
  }
}

/**
 * Run `fn` inside a transaction scoped to one organization. Row-level security policies read
 * `app.org_id`, so queries can only see and write that organization's rows. Pass `null` for
 * global tables (users, sessions, platform settings): tenant tables then return no rows.
 */
export async function withTenant<T>(orgId: string | null, fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('begin');
    await client.query("select set_config('app.org_id', $1, true)", [orgId ?? '']);
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export const withGlobal = <T>(fn: (db: Db) => Promise<T>) => withTenant(null, fn);
