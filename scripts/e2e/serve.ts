/**
 * Starts a complete, separate copy of Orbit for browser tests: own database, queue, storage and ports.
 * It never reads .env and never touches the real database. Web: http://localhost:3010
 *
 *   docker run --rm -d --name aisos-test -p 127.0.0.1:55439:5432 -e POSTGRES_PASSWORD=postgres postgres:17-alpine
 *   npx tsx scripts/e2e/serve.ts [--fresh]
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import pg from 'pg';
import { Redis } from 'ioredis';
import { runMigrations } from '../../packages/db/src/migrations';
import { startAiStub } from './ai-stub';
import { startSocialStub } from './social-stub';
import { startFeedStub } from './feed-stub';
import { E2E } from './fixture';

const root = resolve(import.meta.dirname, '../..');
const dir = resolve(root, 'data/e2e');
mkdirSync(dir, { recursive: true });
const keyFile = resolve(dir, 'master.key');
if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32).toString('base64'));

const env: NodeJS.ProcessEnv = {
  ...process.env,
  MASTER_KEY: readFileSync(keyFile, 'utf8').trim(),
  DATABASE_ADMIN_URL: 'postgres://postgres:postgres@127.0.0.1:55439/postgres',
  DATABASE_URL: 'postgres://aisos_app:test-app-password@127.0.0.1:55439/aisos_e2e',
  DATABASE_APP_PASSWORD: 'test-app-password',
  REDIS_URL: 'redis://127.0.0.1:6379/5',
  STORAGE_DIR: resolve(dir, 'storage'),
  API_HOST: '127.0.0.1', API_PORT: '4010', PUBLIC_BASE_URL: 'http://localhost:3010', API_ORIGIN: 'http://127.0.0.1:4010',
  COOKIE_SECURE: 'false', REQUIRE_ADMIN_2FA: 'false', AI_ALLOW_PRIVATE_ENDPOINTS: 'true', LOG_LEVEL: 'warn', MAX_UPLOAD_MB: '200', MEDIA_SERVICE_URL: 'http://127.0.0.1:65530',
  SOCIAL_TEST_ORIGIN: 'http://127.0.0.1:4098', FEED_TEST_ORIGIN: 'http://127.0.0.1:4097', ORBIT_LOCAL_CLAUDE: 'on', CLAUDE_BIN: resolve(root, 'scripts', 'e2e', 'claude-stub.mjs'), NEXT_TELEMETRY_DISABLED: '1', NEXT_DIST_DIR: '.next-e2e',
};

const admin = new pg.Client({ connectionString: env.DATABASE_ADMIN_URL });
await admin.connect();
if ((await admin.query("select 1 from pg_database where datname = 'aisos'")).rowCount) throw new Error('This is not the test database server. Stopped.');
if (process.argv.includes('--fresh')) {
  await admin.query('drop database if exists aisos_e2e with (force)');
  const redis = new Redis(env.REDIS_URL!, { maxRetriesPerRequest: null });
  await redis.flushdb(); // queue number 5 is used only by this test copy
  redis.disconnect();
}
await admin.end();
await runMigrations({ adminUrl: env.DATABASE_ADMIN_URL!, appUrl: env.DATABASE_URL!, appPassword: env.DATABASE_APP_PASSWORD! });
await startAiStub(E2E.stubPort);
await startSocialStub(4098);
await startFeedStub(4097);

const children: ChildProcess[] = [];
const start = (name: string, args: string[], cwd: string) => {
  const c = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const say = (b: Buffer) => process.stdout.write(b.toString().split('\n').filter(Boolean).map((l) => `[${name}] ${l}\n`).join(''));
  c.stdout!.on('data', say);
  c.stderr!.on('data', say);
  c.on('exit', (code) => { console.log(`[${name}] stopped (${code})`); stop(); });
  children.push(c);
};
let stopping = false;
const stop = () => { if (stopping) return; stopping = true; children.forEach((c) => c.kill()); setTimeout(() => process.exit(), 800); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

start('api', ['--import', 'tsx', 'src/server.ts'], resolve(root, 'apps/api'));
start('worker', ['--import', 'tsx', 'src/index.ts'], resolve(root, 'apps/worker'));
const next = createRequire(resolve(root, 'apps/web/package.json')).resolve('next/dist/bin/next');
start('web', process.argv.includes('--built') ? [next, 'start', '-p', '3010'] : [next, 'dev', '-p', '3010'], resolve(root, 'apps/web'));

// First start: create the test account and import the three companies.
for (let i = 0; i < 60; i++) {
  const s = await fetch('http://127.0.0.1:4010/auth/setup-status').then((r) => r.json() as any).catch(() => null);
  if (!s) { await new Promise((r) => setTimeout(r, 500)); continue; }
  if (s.needsSetup) {
    const r = await fetch('http://127.0.0.1:4010/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json', 'x-aisos-csrf': '1' }, body: JSON.stringify({ name: 'Test Owner', email: E2E.email, password: E2E.password, orgName: 'Test Agency' }) });
    if (!r.ok) throw new Error(`Setup failed: ${await r.text()}`);
    await new Promise<void>((done, fail) => spawn(process.execPath, ['--import', 'tsx', 'scripts/seed/run.ts'], { cwd: root, env, stdio: 'inherit' }).on('exit', (c) => (c ? fail(new Error('Seed failed')) : done())));
  }
  console.log('[e2e] ready: http://localhost:3010');
  break;
}
