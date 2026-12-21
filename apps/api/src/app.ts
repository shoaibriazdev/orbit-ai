import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { env } from './env';
import { csrfGuard, loadSession, tokenGuard } from './lib/auth';
import { errorHandler } from './lib/errors';
import { closeQueues } from './lib/queues';
import { aiRoutes } from './routes/ai';
import { contentRoutes } from './routes/content';
import { designRoutes } from './routes/designs';
import { imageRoutes } from './routes/images';
import { insightRoutes } from './routes/insights';
import { authRoutes } from './routes/auth';
import { mediaRoutes } from './routes/media';
import { orgRoutes } from './routes/orgs';
import { platformRoutes } from './routes/platform';
import { socialRoutes } from './routes/social';
import { systemRoutes } from './routes/system';
import { workspaceRoutes } from './routes/workspaces';
import { feedRoutes } from './routes/feeds';
import { claudeLocalRoutes } from './routes/claude-local';
import { studioRoutes } from './routes/studio';

export async function buildApp(opts: { logger?: boolean } = {}) {
  const e = env();
  const app = Fastify({
    logger: opts.logger === false || e.logLevel === 'silent' ? false : { level: e.logLevel, serializers: { req: (r) => ({ method: r.method, path: r.url.split("?")[0] }) }, redact: ['req.headers.cookie', 'req.headers.authorization'] },
    trustProxy: true,
    bodyLimit: 1_000_000,
  });
  app.decorateRequest('auth', null);
  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-origin' } });
  await app.register(cookie);
  await app.register(rateLimit, { max: 600, timeWindow: '1 minute' });
  await app.register(multipart, { limits: { fileSize: e.maxUploadMb * 1024 * 1024, files: 1, fields: 10 } });
  app.setErrorHandler(errorHandler);
  app.addHook('onRequest', csrfGuard);
  app.addHook('onRequest', loadSession);
  app.addHook('onRequest', tokenGuard);
  app.addHook('onClose', async () => closeQueues());

  await app.register(systemRoutes);
  await app.register(authRoutes);
  await app.register(orgRoutes);
  await app.register(workspaceRoutes);
  await app.register(feedRoutes);
  await app.register(claudeLocalRoutes);
  await app.register(studioRoutes);
  await app.register(mediaRoutes);
  await app.register(socialRoutes);
  await app.register(aiRoutes);
  await app.register(contentRoutes);
  await app.register(designRoutes);
  await app.register(imageRoutes);
  await app.register(insightRoutes);
  await app.register(platformRoutes);
  return app;
}
