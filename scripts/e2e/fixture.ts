/** Test-only account of the separate local test copy (scripts/e2e/serve.ts). It does not exist anywhere else. */
export const E2E = {
  baseUrl: 'http://localhost:3010',
  email: 'owner@orbit.test',
  password: 'Local-e2e-only-2026',
  stubPort: 4099,
  stubUrl: 'http://127.0.0.1:4099/v1',
};
