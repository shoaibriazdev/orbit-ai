import { Queue } from 'bullmq';
import { env } from '../env';

/** Queue names shared by the API, the Node worker and the Python media service. */
export const QUEUES = {
  media: 'media', // consumed by services/media (Python)
  maintenance: 'maintenance', // consumed by apps/worker (Node)
  generation: 'generation', // AI campaigns, consumed by apps/worker (Node)
} as const;

export function redisConnection() {
  const u = new URL(env().redisUrl);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username || undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: u.pathname && u.pathname !== '/' ? Number(u.pathname.slice(1)) : 0,
    tls: u.protocol === 'rediss:' ? {} : undefined,
  };
}

const cache = new Map<string, Queue>();

export function queue(name: string): Queue {
  let q = cache.get(name);
  if (!q) {
    q = new Queue(name, {
      connection: redisConnection(),
      defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 1000, removeOnFail: 5000 },
    });
    cache.set(name, q);
  }
  return q;
}

export async function closeQueues(): Promise<void> {
  await Promise.all([...cache.values()].map((q) => q.close()));
  cache.clear();
}
