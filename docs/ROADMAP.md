# Roadmap

_Last updated: 2026-12-13 (M1 retested on Windows with optional local 2FA enrollment). Feature-level status is tracked in TASKS.md._

Each milestone ends only when its tests pass **and** the "evidence" item is shown with real accounts or real files. Mock responses are allowed in unit tests but never count as evidence.

| # | Status | Milestone | Main output | Evidence of done | Needs from Shoaib |
|---|---|---|---|---|---|
| **M0** | ✅ done | Research & design | REPOSITORY-AUDIT, LICENSE-REPORT, ARCHITECTURE, ROADMAP, TASKS, SECURITY | Docs reviewed | D-1, D-4, D-6 decided ✔ |
| **M1** | ✅ done 2026-12-11 | Foundation | Monorepo, auth + 2FA, orgs/companies, RBAC, RLS, brand profiles, knowledge base, media library, AI provider settings, audit log, kill switch, workers, dashboard (CI + Docker run move to M7) | 34 Node tests + 4 Python tests green on real PostgreSQL/Valkey; E2E upload → Python probe → DB | — |
| **M2** | Read-only trial tested with simulations. Live acceptance blocked on Google OAuth client | YouTube connection | OAuth (PKCE), encrypted tokens, refresh job, reconnect notice, capability matrix | A real channel connected; token refresh observed in logs | Google Cloud project with YouTube Data API v3 + OAuth client; a test channel |
| **M3** | CPU CLI tested on synthetic footage. Real review and dashboard pending | Video pipeline v1 | Upload → normalize → transcribe → silence/retake cut → captions → 9:16 + 16:9 render → thumbnails; EDL timeline view | A real raw video becomes an edited video; output reviewed by eye | 2–3 sample raw videos (talking head) |
| **M4** | pending | AI content v1 | Brand KB, title/description/tags/caption generation, claim checker, duplicate check, cost meter | Generated metadata for the M3 video; a planted wrong price is blocked | Claude and/or Gemini API key; brand facts for one test company |
| **M5** | pending | Approval + publish | Draft → review → approve → scheduled publish, idempotent, status tracking | Video live on YouTube (private until the Google project passes audit) with correct metadata | — |
| **M6** | pending | Inbox v1 | Comment polling, dedupe, sentiment/intent, AI reply draft, approve → reply posted | A real comment on a channel video answered through the app | A public video on the test channel where a comment can be left |
| **M7** | pending | Vertical-slice hardening | End-to-end test script, backups + restore test, monitoring, docs (setup, deploy, API) | Full slice re-run from scratch on a clean install | VPS details if deploying |
| M8 | pending | Meta (Facebook Page, Instagram, Threads) | Providers + webhooks + inbox | Real publish + comment reply | Meta app, Business Verification, App Review |
| M9 | pending | LinkedIn, Pinterest, Google Business Profile | Providers | Real publish | Platform approvals |
| M10 | pending | TikTok, X | Providers with required UX / spend caps | Real publish (TikTok private until audit) | TikTok audit, X API credits |
| M11 | pending | Video pipeline v2 + Graphic Design Studio | Face-tracked reframe, highlight clips, B-roll + music (licensed), transitions, GPU profile | Side-by-side CPU vs GPU render | Licensed music/B-roll source |
| M12 | pending | SEO & trends | Search Console, Google Trends (where officially available), keyword sources via paid APIs, hashtag suggestions, UTM builder | Report with sourced numbers only | Search Console access; keyword API choice and budget |
| M13 | pending | Agents + command center | Tool registry, scoped agents, plans with approval, EN/UR/Roman Urdu commands | Command "is hafte ki 3 YouTube shorts plan karo" produces a reviewed plan | — |
| M14 | pending | Analytics & reports | Metrics sync, weekly/monthly reports, recommendations | Report for a real workspace | — |
| M15 | pending | Production | Deployment guide, hardening, load test, security review | Running on VPS behind TLS | VPS + domain |

## External approvals and costs (start early — they take weeks)

- **YouTube API audit** — needed so uploads can be public and for more quota.
- **Meta App Review + Business Verification** — needed for other businesses' Pages/Instagram.
- **TikTok Content Posting API audit** — needed for public posts.
- **LinkedIn Community Management API** access — needed for company Pages.
- **X API** — pay-per-use credits (no free tier).
- **AI APIs** — Claude / Gemini usage is billed per token, separately from any chat subscription.
- **GPU** — optional; CPU works but renders are slower.
