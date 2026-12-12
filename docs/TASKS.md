# Tasks

Status legend: **implemented+tested** · **implemented (untested)** · **blocked** (needs something from Shoaib or an outside approval) · **pending** (not started).
"Tested" means an automated test or the recorded end-to-end run below; tests never use fake provider responses as proof that a real integration works.

## M0 — Research & design — DONE
- [x] Repo metadata, README, LICENSE for 18 repos; manifests of Postiz, Postmill, OpenPost, Mixpost; security advisories
- [x] REPOSITORY-AUDIT, LICENSE-REPORT, ARCHITECTURE, ROADMAP, TASKS, SECURITY
- [x] Decisions confirmed by Shoaib: D-1 own proprietary core · D-4 YouTube first, then Facebook + Instagram · D-6 closed-source

## M1 — Foundation — DONE (2026-12-11)

| Feature | Status | Evidence |
|---|---|---|
| npm-workspaces monorepo (apps/api, apps/web, apps/worker, packages/core·db·ai, services/media) | implemented+tested | typecheck clean |
| PostgreSQL schema + migrations runner (roles `aisos_owner` / `aisos_app`) | implemented+tested | test DB rebuilt from scratch each run |
| Row-level security on every tenant table; app role has no DELETE and cannot edit audit log | implemented+tested | `api.test.ts › RLS holds at the database level` |
| Cross-tenant isolation through the API | implemented+tested | `api.test.ts › a second organization is invisible` |
| Auth: first-run setup, login, logout, sessions (hashed tokens, revocation), password change, password policy | implemented+tested | `api.test.ts › setup and authentication` |
| TOTP 2FA + `REQUIRE_ADMIN_2FA` enforcement, optional local enrollment and policy-aware setup | implemented+tested | RFC 6238 vector + `two-factor authentication` tests |
| CSRF header guard, rate limits, Helmet headers | implemented+tested (CSRF) / implemented (limits) | CSRF test |
| Roles: owner, admin, manager, editor, reviewer, analyst; permission matrix | implemented+tested | core + API tests |
| Organizations, members (one-time password for new users) | implemented+tested | |
| Companies (workspaces) with operating mode manual / assisted / autonomous | implemented+tested | |
| Brand profiles (Brand DNA) | implemented+tested | |
| Knowledge base with verification; edits clear verification | implemented+tested | |
| Media library: streamed upload, SHA-256, type allow-list, signed URLs, archive (no delete), licence field | implemented+tested | upload/signed-URL/415 tests + E2E |
| Python media service: `/health` (ffmpeg, GPU/CPU detection), ffprobe analysis | implemented+tested | `pytest` 4/4 with real ffmpeg |
| BullMQ: API → `media` queue → Python worker → DB update | implemented+tested | E2E run: 1080×1920 test video → probe `done` |
| Node worker: token-expiry scan, heartbeat, kill-switch guard | implemented+tested | `worker.test.ts` |
| Social account interface: 9-platform catalogue, honest status, disconnect wipes tokens | implemented+tested | |
| Platform OAuth app credentials (encrypted, never returned) | implemented+tested | |
| AI providers: Claude, Gemini, OpenAI, DeepSeek, Ollama, OpenAI-compatible; encrypted keys; priority + model fallback; connection test; token + cost metering; monthly budgets | implemented+tested **against a local stub only** | `ai.test.ts`, `api.test.ts › AI providers` |
| AI Assistant grounded in brand + verified knowledge only | implemented+tested (stub) | system-prompt test |
| SSRF guard for configurable endpoints | implemented+tested | |
| Hash-chained audit log + verification + tamper detection | implemented+tested | |
| Emergency stop (organization + platform) | implemented+tested | |
| Dashboard (Next.js 15, Tailwind 4, light/dark, 24 sidebar modules with honest status) | implemented; build + all routes return 200 | `next build`, E2E page check |
| Docker Compose, Dockerfiles, nginx | implemented (untested) | Docker not available in the build VM → M7 |
| Real AI provider call (Claude/Gemini/…) | **blocked** | needs an API key in Settings → AI providers |
| Dashboard visual review on Windows | pending | Shoaib to open http://localhost:3000 |

### Known limitations carried forward
- Storage driver is local disk; S3-compatible driver → M7.
- No email service: new members get a one-time password shown once; no forced change on first login yet.
- Permissions are per organization; per-company restrictions for a member → M5 (client portal).
- AI cost is only as accurate as the per-provider prices entered in Settings.

## M2 — YouTube connection — implemented in part, live test blocked
- [x] Tested with simulated Google responses only — Google OAuth (PKCE + state bound to session and company)
- [x] Tested with simulated Google responses only — Token storage with org DEK, refresh handler, `needs_reconnect` flow
- [x] Tested with simulated Google responses only — Channel info + capability detection, UTC channel lookup attempt counter in Valkey (not Google project quota)
- [ ] **blocked until provided:** Google Cloud project with YouTube Data API v3, OAuth client (Web), test channel; redirect URI `http://localhost:3000/api/oauth/youtube/callback`

## M3 — Video pipeline v1
- [x] Windows CPU CLI tested with seven pytest cases and synthetic English speech using faster-whisper tiny.en, FFmpeg 9 and PySceneDetect 0.7.4. Inspected one caption frame.
- [x] Silence cuts, optional English fillers and exact consecutive repeated sentences, timing JSON, scene boundaries, denoise, loudness normalization, retimed word captions, 9:16 and 16:9 center crop previews and thumbnail.
- [ ] Pending queue and dashboard integration, timeline, animated styling, long-file and GPU validation, Linux headless tests and real footage review.
- [ ] needs 2–3 real raw videos from Shoaib

## M4 — AI content v1 · M5 — Approval + publish · M6 — Inbox v1 · M7 — Hardening
See ROADMAP.md. Unchanged from the M0 plan.

## Missing inputs from Shoaib
1. An AI API key (Claude or Gemini) — enter it in Settings → AI providers, then click **Test connection**.
2. Google Cloud OAuth client for YouTube (M2).
3. Sample raw videos + facts for one test company (M3–M4).
4. Windows inventory completed 2026-12-13. Node 24.14, npm 11.9, Git 2.54, py 3.12.10, FFmpeg 9.0.2, Docker Desktop on WSL2, i5-10210U, 15.85 GiB RAM, Intel UHD. Use py or the virtual environment because python resolves to a Store alias.

Windows regression run passed 35 Node tests on dedicated Postgres 17 and Valkey 8 plus four original media tests. OAuth requires a real test before release. Disconnect clears local tokens only. Remote revocation and the consent denial UX review remain pending.
