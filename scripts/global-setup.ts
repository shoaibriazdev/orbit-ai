// Creates a FRESH test database (aisos_test) and applies all migrations before the test run.
import './test-env';
import pg from 'pg';
import { runMigrations } from '../packages/db/src/migrations';

export default async function setup() {
  const adminUrl = process.env.DATABASE_ADMIN_URL!;
  const appUrl = process.env.DATABASE_URL!;
  const dbName = new URL(appUrl).pathname.slice(1);
  if (dbName !== 'aisos_test') throw new Error('Refusing to reset a database that is not aisos_test');
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  if ((await admin.query("select 1 from pg_database where datname='aisos'")).rowCount) {
    await admin.end();
    throw new Error('Use a dedicated PostgreSQL test cluster. See docs/SETUP.md');
  }
  await admin.query('drop database if exists aisos_test with (force)');
  await admin.end();
  await runMigrations({ adminUrl, appUrl, appPassword: process.env.DATABASE_APP_PASSWORD! });
}
