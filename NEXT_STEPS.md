# Next steps

1. Sign in and enter the AI keys in API Management. Use new Groq keys, because old ones were exposed earlier.
2. Set up the Facebook app once, then connect Facebook and Instagram for each company. See SOCIAL_CONNECT.md.
3. Test real AI providers and one real social login.
4. Finish the server check: build all images, start them and sign in.
5. Sign in Claude Code once (`claude auth login` in PowerShell), then press AI Assistant at the top of Orbit.
   Or connect Claude Code itself: in Orbit open Settings, Claude, and follow the three steps there.
6. In Trends & News, add Google Trends for Pakistan and a few news feeds for each company.
7. Build posting through the official APIs. It stays off until it is switched on.
8. Build analytics from connected accounts, then Comments & Inbox (needs comment permissions from each platform).
9. For Urdu voiceovers: add an Urdu voice in Windows settings if Windows offers one, or connect a paid speech service (only with permission).

Browser tests: start Docker container `aisos-test` (command in `scripts/e2e/serve.ts`), run `npx tsx scripts/e2e/serve.ts --fresh`, then `npx tsx scripts/e2e/demo-data.ts`, then `npx playwright test`.
