# Next steps

1. Run the phone test again, then a production build.
2. Test backup.bat, then start.bat, on the real setup. Migration 002 has not run there. A checked backup is `data/backups/aisos-before-orbit-2026-12-19.dump`.
3. Sign in, run add-companies.bat, and enter the AI keys in API Management.
4. Test real providers with those keys.
5. Write README, INSTALLATION, VPS_DEPLOYMENT, FEATURE_CHECKLIST, DEVELOPMENT_LOG and API_STATUS.
6. Build the parts marked "Later", starting with news automation and official publishing.

Browser tests: start Docker container `aisos-test` (command in `scripts/e2e/serve.ts`), run `npx tsx scripts/e2e/serve.ts --fresh`, then `npx tsx scripts/e2e/demo-data.ts`, then `npx playwright test`.
