import { defineConfig } from '@playwright/test';
import { E2E } from './scripts/e2e/fixture';

/** Browser tests against the separate local test copy. Start it first: npx tsx scripts/e2e/serve.ts --fresh, then demo-data.ts. */
export default defineConfig({
  testDir: 'scripts/e2e',
  testMatch: '*.e2e.ts',
  outputDir: 'data/e2e/results',
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: 'line',
  use: { baseURL: E2E.baseUrl, channel: 'chrome', viewport: { width: 1440, height: 900 }, screenshot: 'only-on-failure', actionTimeout: 20_000 },
});
