import { closePool } from '@aisos/db';
import { buildApp } from './app';
import { env } from './env';

const app = await buildApp();
const { host, port } = env();

const shutdown = async (signal: string) => {
  app.log.info(`${signal} received, shutting down`);
  await app.close();
  await closePool();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ host, port });
