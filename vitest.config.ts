import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

// Files share one test database, and api.test.ts checks the first-run setup, so the order is fixed.
class ByPath extends BaseSequencer {
  async sort(files: TestSpecification[]) {
    return [...files].sort((a, b) => a.moduleId.localeCompare(b.moduleId));
  }
}

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/api/test/**/*.test.ts', 'apps/worker/test/**/*.test.ts'],
    setupFiles: ['./scripts/test-env.ts'],
    globalSetup: ['./scripts/global-setup.ts'],
    fileParallelism: false,
    sequence: { sequencer: ByPath },
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
