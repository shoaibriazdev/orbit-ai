import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

function quoteIdent(s: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(s)) throw new Error(`Unsafe identifier: ${s}`);
  return `"${s}"`;
}

/**
 * Creates the database and roles if needed, then applies pending SQL migrations as aisos_owner.
 * Roles: aisos_owner (owns tables, NOLOGIN) and aisos_app (LOGIN, NOBYPASSRLS, never table owner).
 */
export async function runMigrations(opts: { adminUrl: string; appUrl: string; appPassword: string; log?: (m: string) => void }) {
  const log = opts.log ?? (() => undefined);
  const app = new URL(opts.appUrl);
  const dbName = decodeURIComponent(app.pathname.replace(/^\//, ''));
  const appRole = decodeURIComponent(app.username);
  if (appRole !== 'aisos_app') throw new Error('DATABASE_URL must use the aisos_app role');

  const admin = new pg.Client({ connectionString: opts.adminUrl });
  await admin.connect();
  try {
    const roles = await admin.query<{ rolname: string }>("select rolname from pg_roles where rolname in ('aisos_owner','aisos_app')");
    const have = new Set(roles.rows.map((r) => r.rolname));
    if (!have.has('aisos_owner')) {
      await admin.query('create role aisos_owner nologin');
      log('created role aisos_owner');
    }
    if (!have.has('aisos_app')) {
      await admin.query('create role aisos_app login nobypassrls');
      log('created role aisos_app');
    }
    await admin.query(`alter role aisos_app with login nobypassrls password ${pg.escapeLiteral(opts.appPassword)}`);
    await admin.query('grant aisos_owner to current_user');
    const exists = await admin.query('select 1 from pg_database where datname = $1', [dbName]);
    if (exists.rowCount === 0) {
      await admin.query(`create database ${quoteIdent(dbName)} owner aisos_owner`);
      log(`created database ${dbName}`);
    }
  } finally {
    await admin.end();
  }

  const adminDbUrl = new URL(opts.adminUrl);
  adminDbUrl.pathname = `/${dbName}`;
  const client = new pg.Client({ connectionString: adminDbUrl.toString() });
  await client.connect();
  try {
    await client.query('alter schema public owner to aisos_owner');
    await client.query(`grant connect on database ${quoteIdent(dbName)} to aisos_app`);
    await client.query('set role aisos_owner');
    await client.query(
      'create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())',
    );
    const applied = new Set((await client.query<{ name: string }>('select name from schema_migrations')).rows.map((r) => r.name));
    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await readFile(join(MIGRATIONS_DIR, file), 'utf8');
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('insert into schema_migrations (name) values ($1)', [file]);
        await client.query('commit');
        log(`applied ${file}`);
      } catch (err) {
        await client.query('rollback');
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
    }
  } finally {
    await client.end();
  }
}
