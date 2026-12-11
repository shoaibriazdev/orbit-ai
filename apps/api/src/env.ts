// Read lazily so tests can set process.env before the first call.
export function env() {
  return {
    host: process.env.API_HOST ?? '127.0.0.1',
    port: Number(process.env.API_PORT ?? 4000),
    redisUrl: process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
    storageDir: process.env.STORAGE_DIR ?? './data/storage',
    maxUploadMb: Number(process.env.MAX_UPLOAD_MB ?? 2048),
    cookieSecure: process.env.COOKIE_SECURE === 'true',
    sessionDays: Number(process.env.SESSION_DAYS ?? 7),
    requireAdmin2fa: process.env.REQUIRE_ADMIN_2FA !== 'false',
    allowPrivateAiEndpoints: process.env.AI_ALLOW_PRIVATE_ENDPOINTS === 'true',
    mediaServiceUrl: process.env.MEDIA_SERVICE_URL ?? 'http://127.0.0.1:8000',
    logLevel: process.env.LOG_LEVEL ?? 'info',
  };
}
