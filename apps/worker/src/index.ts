import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { closePool } from '@aisos/db';
import { automationScan, campaignJob, duePostsScan, feedScan, stuckCampaigns, tokenRefreshScan } from './jobs';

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
await maintenance.upsertJobScheduler('due-posts', { every: 30_000 }, { name: 'due-posts' });
await maintenance.upsertJobScheduler('feeds', { every: 10 * 60_000 }, { name: 'feeds' });
await maintenance.upsertJobScheduler('automations', { every: 60_000 }, { name: 'automations' });
await maintenance.upsertJobScheduler('recover-campaigns', { every: 5 * 60_000 }, { name: 'recover-campaigns' });

const generation = new Queue('generation', { connection, defaultJobOptions: { attempts: 2, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 500, removeOnFail: 1000 } });
const again = (orgId: string, campaignId: string, delay: number, why: string) =>
  generation.add('campaign', { orgId, campaignId }, { delay, jobId: `campaign-${campaignId}-${why}-${Date.now()}` });

const worker = new Worker(
  'maintenance',
  async (job) => {
    switch (job.name) {
      case 'token-refresh-scan':
        return tokenRefreshScan();
      case 'due-posts':
        return duePostsScan();
      case 'feeds':
        return feedScan();
      case 'automations':
        return automationScan(async (orgId, campaignId) => { await again(orgId, campaignId, 0, 'automation'); });
      case 'recover-campaigns': {
        const busy = new Set((await generation.getJobs(['active', 'waiting', 'delayed'])).map((j) => j?.data?.campaignId));
        const stuck = (await stuckCampaigns()).filter((c) => !busy.has(c.campaign_id));
        for (const c of stuck) await again(c.org_id, c.campaign_id, 0, 'recover');
        return { recovered: stuck.length };
      }
      default:
        throw new Error(`Unknown maintenance job: ${job.name}`);
    }
  },
  { connection, concurrency: 2 },
);

worker.on('completed', (job, result) => job.name !== 'due-posts' && !(job.name === 'automations' && !(result as any)?.results?.length) && log('job completed', { queue: 'maintenance', job: job.name, result }));
worker.on('failed', (job, err) => log('job failed', { queue: 'maintenance', job: job?.name, error: err.message }));

// One campaign at a time: free AI plans share one small limit per minute.
const generator = new Worker(
  'generation',
  async (job) => {
    const { orgId, campaignId } = job.data;
    const r = await campaignJob(orgId, campaignId);
    if (r.retryInMs) await again(orgId, campaignId, r.retryInMs, 'wait');
    return r;
  },
  { connection, concurrency: 1 },
);
generator.on('completed', (job, result) => log('job completed', { queue: 'generation', job: job.name, result }));
generator.on('failed', (job, err) => log('job failed', { queue: 'generation', job: job?.name, error: err.message }));

// Heartbeat so the dashboard can show whether the worker is running.
const redis = new Redis(connection);
const beat = () => redis.set('aisos:worker:heartbeat', String(Date.now()), 'EX', 120).catch(() => undefined);
await beat();
const timer = setInterval(beat, 15_000);
log('worker started', { queues: ['maintenance', 'generation'] });

const shutdown = async () => {
  clearInterval(timer);
  await Promise.all([worker.close(), generator.close()]);
  await generation.close();
  await maintenance.close();
  redis.disconnect();
  await closePool();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
