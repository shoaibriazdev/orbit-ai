# Next steps

1. Sign in and enter the AI keys in API Management. Use new Groq keys, because old ones were exposed earlier.
2. Set up the Facebook app once, then connect Facebook and Instagram for each company. See SOCIAL_CONNECT.md.
3. Test real AI providers and one real social login.
4. Finish the server check: build all images, start them and sign in.
5. Build posting through the official APIs. It stays off until it is switched on.
6. Build the parts marked "Later", starting with news automation.

Browser tests: start Docker container `aisos-test` (command in `scripts/e2e/serve.ts`), run `npx tsx scripts/e2e/serve.ts --fresh`, then `npx tsx scripts/e2e/demo-data.ts`, then `npx playwright test`.
