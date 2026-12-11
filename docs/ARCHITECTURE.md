# Architecture — AI Social Media Operating System

**Status:** Milestone 0 design. Depends on decision **D-1 = own core** (see REPOSITORY-AUDIT.md §4).

## 1. Goals and non-goals

**Goals:** many companies (tenants) in one installation, strict data isolation, official-API-only social integrations, a real automatic video pipeline, AI content grounded in verified company facts, human approval by default, full audit trail, and an emergency stop for every automatic action.

**Non-goals:** browser automation, password logins to social platforms, scraping, bypassing API limits, guaranteed SEO rankings, invented keyword volumes.

## 2. System overview

```
                        ┌──────────────┐
  Browser ──HTTPS──►    │    Nginx     │  TLS, rate limits, upload size limits
                        └──────┬───────┘
          ┌────────────────────┼─────────────────────┐
          ▼                    ▼                     ▼
   apps/web (Next.js)   apps/api (Fastify)    /webhooks/* (in apps/api)
   UI, dashboard,       REST + OpenAPI,       signature-verified platform
   command center       auth, RBAC, tenancy   callbacks → queue
          │                    │
          └──────────┬─────────┘
                     ▼
        PostgreSQL (row-level security)   Valkey/Redis (BullMQ queues, rate limits)
                     ▲                              │
                     │                              ▼
   apps/worker (Node, BullMQ)            services/media (Python FastAPI + BullMQ py)
   publish · token refresh · inbox poll  transcribe · cut · captions · crop · render
   analytics sync · AI agents · email    thumbnails · scene detect (CPU / optional GPU)
                     │                              │
                     └──────────► S3-compatible object storage ◄┘
                                  (raw uploads, renders, thumbnails)

   packages/ai ──► Claude API · Gemini API · OpenAI-compatible local model (Ollama / vLLM)
```

## 3. Monorepo layout (pnpm + Turborepo)

```
ai-social-os/
  apps/web           Next.js 15 App Router, TypeScript, Tailwind 4 (shadcn-style components written in-house)
  apps/api           Fastify 5, Zod validation, own session + TOTP auth
  apps/worker        BullMQ processors (Node)
  services/media     FastAPI + ffmpeg + faster-whisper + PySceneDetect (Python 3.12)
  packages/db        SQL migrations, RLS policies, withTenant() helper, hash-chained audit log
  packages/providers SocialProvider interface + one folder per platform
  packages/ai        LLM provider interface, prompt templates, guardrails, cost meter
  packages/core      domain types, permissions, audit logger, idempotency, crypto
  packages/ui        shared shadcn components
  infra/             docker-compose.yml, nginx, backup scripts, env templates
  docs/              this folder
```

## 4. Multi-tenancy and isolation

- Tenant = **Organization** (an agency, or a single company). Inside it: **Workspaces** = one per brand/company client. Every business row carries `org_id` and `workspace_id`.
- **PostgreSQL row-level security (RLS)** on every tenant table: `USING (org_id = current_setting('app.org_id')::uuid)`. The API opens each request transaction with `SET LOCAL app.org_id = …` / `app.workspace_ids = …`. The application DB role has **no BYPASSRLS**; migrations use a separate owner role.
- Workers receive `org_id` inside the job payload and set the same session variables before any query. A job without `org_id` is rejected.
- Object storage keys are prefixed `org/<org_id>/ws/<workspace_id>/…`; files are served only through short-lived signed URLs after a permission check (no public "serve local file by path" route — see SECURITY.md).
- Tests: an automated **cross-tenant test suite** creates two orgs and asserts every API route and repository function returns 404/403 for the other org's IDs.

## 5. Roles and permissions

`owner`, `admin`, `manager`, `editor`, `reviewer` (approve only), `analyst` (read-only), plus **agent service accounts**. Permissions are fine-grained strings (`post.publish`, `reply.send`, `account.connect`, `ai.spend`, …) checked in one `authorize()` function; agents get the same permission model with tighter scopes.

## 6. Social provider layer

```ts
interface SocialProvider {
  id: 'youtube' | 'facebook' | 'instagram' | 'linkedin' | 'tiktok' | 'x' | 'threads' | 'pinterest' | 'gbp';
  capabilities(account): Capabilities;          // what this account can do right now
  authUrl(state, pkce): URL;                    // official OAuth only
  exchangeCode(code, pkce): TokenSet;
  refresh(tokens): TokenSet;
  publish(job: PublishJob): PublishResult;      // idempotent by job.idempotencyKey
  getPostStatus(remoteId): RemoteStatus;
  listComments(since): Comment[];               // poll where no webhook exists
  reply(commentId, text): RemoteId;
  metrics(remoteId | range): Metrics;
  verifyWebhook?(req): boolean;
}
```

- Tokens are encrypted (see SECURITY.md) and refreshed by a scheduled job before expiry. A failed refresh marks the account `needs_reconnect` and notifies the workspace admins.
- `capabilities()` returns a typed matrix (`publishVideo`, `publishImage`, `publishCarousel`, `readComments`, `replyComments`, `readDMs`, `sendDMs`, `analytics`, `webhooks`) used by the UI to hide or label unsupported features.

### 6.1 Platform facts that shape the design (checked 2026-12-11; re-check before each integration)

| Platform | Key constraint |
|---|---|
| YouTube | Default quota **10,000 units/day** for most endpoints, plus a separate **100 `videos.insert` calls/day** bucket. Uploads from **unverified API projects created after 28 July 2020 are forced to private** until the project passes YouTube's API audit. There is **no comment webhook** → comments are polled (`commentThreads.list`, 1 unit). Reply via `comments.insert` (50 units). |
| TikTok | Content Posting API: **unaudited clients can post only private (SELF_ONLY)**, to private accounts, max 5 users / 24 h. Public posting needs TikTok's audit. Required posting UX (privacy choice, branded-content disclosure) must be built in. |
| X | **Pay-per-use** credits, no free tier. Third-party pricing pages report about $0.015 per post and about $0.20 per post containing a link — confirm on docs.x.com before enabling. Per-workspace spend caps required. |
| Meta (Facebook Pages, Instagram Professional, Threads) | OAuth via a Meta app; posting, comments and messaging permissions need **App Review + Business Verification** when serving other people's accounts. Webhooks signed with `X-Hub-Signature-256`. Messaging has time-window rules. Exact permission names to be confirmed at integration time. |
| LinkedIn | Personal posting is open; company Page posting, comments and analytics need approved access to the Community Management API. |
| Pinterest, Google Business Profile | Both need developer access approval; GBP API access is requested per Google Cloud project. |

Unsupported or not-yet-approved features are shown as **"Not available — needs <platform> approval"** in the UI, never silently skipped.

## 7. Video pipeline (services/media)

A job is a **pipeline of steps** recorded in an **Edit Decision List (EDL) JSON** (idea borrowed from Vedit / MakeMyClip): every automatic decision is a reversible entry, so the editable timeline in the UI is just a view of the EDL.

1. **Ingest** — upload via resumable multipart to S3; `ffprobe` validation (codec, duration, size limits); virus/format check.
2. **Audio prep** — loudness normalization (`loudnorm`, EBU R128), noise reduction (`afftdn` / `arnndn`).
3. **Transcribe** — faster-whisper with word timestamps (CPU `int8` default; CUDA `float16` when `GPU=true`). Languages include English and Urdu.
4. **Cut** — silence removal (audio threshold, or auto-editor), filler words, **repeated-take detection** (transcript n-gram similarity: keep the last complete take).
5. **Structure** — PySceneDetect scene cuts; LLM picks highlights / hooks from the transcript (with timestamps validated against the transcript).
6. **Reframe** — 9:16 / 1:1 / 4:5 smart crop with face tracking (OpenCV/MediaPipe face detection + smoothing); fall back to centre crop.
7. **Captions** — ASS subtitles with word-level highlight styles per brand kit, burned in by FFmpeg; also export SRT/VTT for platform caption upload.
8. **Branding** — logo, intro/outro, lower thirds, transitions (`xfade`), licensed music with auto-ducking (`sidechaincompress`). Every asset stores its licence + source.
9. **Preview render** — low-res fast preset for review; **final render** per target format after approval.
10. **Thumbnails** — candidate frames (sharpness + face + scene score) + brand template text.

Each step is an idempotent BullMQ job with retries; artifacts are content-addressed in S3 so a retry never duplicates work.

## 8. AI layer (packages/ai)

- `LLMProvider` interface: `generate`, `generateStructured(zodSchema)`, `embed`, with adapters for **Claude**, **Gemini**, and **OpenAI-compatible local** endpoints. Provider and model are chosen per workspace and per task.
- **Grounding:** each workspace has a **Brand Knowledge Base** (facts, services, prices, tone, banned claims) stored as verified items with source + verified-by + date; pgvector for retrieval. Generation prompts may only cite KB items; a **claim checker** pass extracts factual claims (prices, numbers, guarantees, medical/legal claims) and blocks any not backed by a KB item.
- **Duplicate prevention:** embedding similarity against the workspace's last N posts.
- **Cost control:** every call metered (tokens × price table) into `ai_usage`; hard monthly budget per workspace and per agent; jobs stop at the cap.

## 9. Agents and command center

- Agents (research, SEO, content, video, design, publishing, engagement, analytics, sales, QA) are **service accounts** that call the same internal API as humans, through a **tool registry**. Each agent has: allowed tools, allowed workspaces, budget, and an **approval policy** (`draft_only` / `needs_approval` / `auto_within_policy`).
- **Command center:** a chat box that accepts English, Urdu and Roman Urdu; the LLM turns the command into a typed **plan** (list of tool calls) that is shown to the user before execution when any step has side effects.
- **Emergency autopilot shutdown:** a global flag and a per-org flag in Redis + DB. Every side-effecting worker checks the flag immediately before the external call; when set, jobs pause (not fail) and the UI shows a red banner.

## 10. Engagement inbox

Webhooks (Meta) or polling (YouTube, LinkedIn) → normalized `interactions` table → dedupe by `(provider, remote_id)` → sentiment + intent (lead, support, complaint, spam, sensitive) → routing rules → AI reply draft → approval (or auto-send only for rule-matched safe categories) → send with per-account rate limits. Sensitive categories (legal, medical, threats, refunds) always escalate to a human.

## 11. Analytics

Scheduled sync per provider into a `metrics_daily` table (only metrics the API actually returns). UTM builder for every link. Weekly/monthly report generation per workspace; recommendations clearly labelled as AI suggestions with the data they are based on.

## 12. Infrastructure

- `docker-compose.yml`: nginx, web, api, worker, media (CPU), media-gpu (profile `gpu`), postgres (+pgvector), valkey, object storage, backup cron.
- Observability: structured JSON logs (pino / structlog) with `request_id`, `org_id`; OpenTelemetry traces; Prometheus metrics; health endpoints; Sentry-compatible error reporting (optional, self-hosted GlitchTip).
- Backups: nightly `pg_dump` + WAL archiving to object storage, encrypted; weekly **restore test** job that restores into a scratch database and runs a smoke query.

## 13. Key design decisions (log)

| ID | Decision | Status |
|---|---|---|
| D-1 | Own core instead of forking Postiz/Postmill | **Approved** by Shoaib 2026-12-11 |
| D-2 | Plain SQL migrations + `pg` driver + Postgres RLS (changed from Drizzle in M1: RLS session variables and policies are clearer in SQL) | Implemented |
| D-3 | BullMQ on Valkey for both Node and Python workers | Implemented + tested (API → Python worker) |
| D-4 | YouTube first, then Facebook + Instagram | **Approved** |
| D-5 | No Remotion in core; FFmpeg + ASS captions | Proposed |
| D-6 | Closed-source proprietary commercial product | **Approved** |
| D-7 | Own auth (scrypt passwords, hashed opaque session tokens, TOTP) instead of Better Auth — fewer dependencies, full control of org/2FA rules | Implemented + tested |
| D-8 | AI adapters call provider HTTP APIs directly (no SDKs); prices per 1M tokens are entered per provider instead of hard-coded | Implemented |
| D-9 | Next.js pinned to 15.x, React 19, Tailwind 4; no Google-font download at build time | Implemented |
| D-10 | Local-disk storage driver first (server-generated keys, signed URLs); S3 driver in M7 | Implemented |
| D-11 | Development runs on the Windows PC; automated tests run in a Linux VM with PostgreSQL 18-beta (embedded) and Valkey 8.1 built from source | Recorded |
