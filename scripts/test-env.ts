// Test environment: real PostgreSQL + Redis/Valkey are required (no mocks for the database).
// Override with TEST_DATABASE_URL / TEST_DATABASE_ADMIN_URL / TEST_REDIS_URL.
import { randomBytes } from 'node:crypto';

process.env.MASTER_KEY ??= randomBytes(32).toString('base64');
process.env.DATABASE_ADMIN_URL =
  process.env.TEST_DATABASE_ADMIN_URL ?? 'postgres://postgres:postgres@127.0.0.1:55439/postgres';
process.env.DATABASE_APP_PASSWORD = 'test-app-password';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://aisos_app:test-app-password@127.0.0.1:55439/aisos_test';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6379/15';
process.env.STORAGE_DIR ??= `/tmp/aisos-test-storage-${process.pid}`;
process.env.REQUIRE_ADMIN_2FA = 'false';
process.env.AI_ALLOW_PRIVATE_ENDPOINTS = 'true';
process.env.LOG_LEVEL = 'silent';
process.env.MEDIA_SERVICE_URL = 'http://127.0.0.1:65530';
