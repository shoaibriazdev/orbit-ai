import type { FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { withGlobal } from '@aisos/db';
import { env } from '../env';
import { requireUser } from '../lib/auth';
import { QUEUES, queue, redisConnection } from '../lib/queues';

async function checkDb(): Promise<{ ok: boolean; message: string }> {
  try {
    const r = await withGlobal(async (db) => (await db.query('select version()')).rows[0].version as string);
    return { ok: true, message: r.split(' ').slice(0, 2).join(' ') };
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }
}

async function checkRedis(): Promise<{ ok: boolean; message: string; workerHeartbeat: string | null }> {
  const c = redisConnection();
  const r = new Redis({ ...c, lazyConnect: true, maxRetriesPerRequest: 1, connectTimeout: 2000 });
  try {
    await r.connect();
    const pong = await r.ping();
    const hb = await r.get('aisos:worker:heartbeat');
    return { ok: pong === 'PONG', message: pong, workerHeartbeat: hb };
  } catch (err) {
    return { ok: false, message: (err as Error).message, workerHeartbeat: null };
  } finally {
    r.disconnect();
  }
}

async function checkMedia(): Promise<{ ok: boolean; message: string; details: unknown }> {
  try {
    const res = await fetch(`${env().mediaServiceUrl}/health`, { signal: AbortSignal.timeout(3000) });
    const j = await res.json();
    return { ok: res.ok && j.ok === true, message: res.ok ? 'reachable' : `HTTP ${res.status}`, details: j };
  } catch (err) {
    return { ok: false, message: `not reachable (${(err as Error).message})`, details: null };
  }
}

export async function systemRoutes(app: FastifyInstance) {
  app.get('/health', async (_req, reply) => {
    const [db, redis] = await Promise.all([checkDb(), checkRedis()]);
    const ok = db.ok && redis.ok;
    return reply.status(ok ? 200 : 503).send({ ok, db: db.ok, redis: redis.ok });
  });

  app.get('/system/status', async (req) => {
    requireUser(req);
    const [db, redis, media] = await Promise.all([checkDb(), checkRedis(), checkMedia()]);
    let queues: Record<string, unknown> = {};
    if (redis.ok) {
      for (const name of Object.values(QUEUES)) {
        try {
          queues[name] = await queue(name).getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed', 'paused');
        } catch {
          queues[name] = null;
        }
      }
    }
    const hbAge = redis.workerHeartbeat ? Date.now() - Number(redis.workerHeartbeat) : null;
    return {
      api: { ok: true },
      database: db,
      redis: { ok: redis.ok, message: redis.message },
      worker: { ok: hbAge !== null && hbAge < 60_000, lastHeartbeatMsAgo: hbAge },
      mediaService: media,
      queues,
    };
  });
}
