import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { closePool } from '@aisos/db';
import { tokenRefreshScan } from './jobs';

const url = new URL(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
const connection = {
  host: url.hostname,
  port: Number(url.port || 6379),
  username: url.username || undefined,
  password: url.password ? decodeURIComponent(url.password) : undefined,
  db: url.pathname && url.pathname !== '/' ? Number(url.pathname.slice(1)) : 0,
  maxRetriesPerRequest: null,
};

const log = (msg: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), service: 'worker', msg, ...extra }));

const maintenance = new Queue('maintenance', { connection });
await maintenance.upsertJobScheduler('token-refresh-scan', { every: 10 * 60_000 }, { name: 'token-refresh-scan' });

const worker = new Worker(
  'maintenance',
  async (job) => {
    switch (job.name) {
      case 'token-refresh-scan':
        return tokenRefreshScan();
      default:
        throw new Error(`Unknown maintenance job: ${job.name}`);
    }
  },
  { connection, concurrency: 2 },
);

worker.on('completed', (job, result) => log('job completed', { queue: 'maintenance', job: job.name, result }));
worker.on('failed', (job, err) => log('job failed', { queue: 'maintenance', job: job?.name, error: err.message }));

// Heartbeat so the dashboard can show whether the worker is running.
const redis = new Redis(connection);
const beat = () => redis.set('aisos:worker:heartbeat', String(Date.now()), 'EX', 120).catch(() => undefined);
await beat();
const timer = setInterval(beat, 15_000);
log('worker started', { queues: ['maintenance'] });

const shutdown = async () => {
  clearInterval(timer);
  await worker.close();
  await maintenance.close();
  redis.disconnect();
  await closePool();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
