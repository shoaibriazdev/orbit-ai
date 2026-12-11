# Repository Audit — AI Social Media Operating System

**Milestone:** 0 (research, no code)
**Audit date:** 2026-12-11
**Method:** GitHub REST metadata, README files, LICENSE files and top-level file trees were downloaded for all 18 repositories (raw copies in `docs/research/`). For the four platform candidates (Postiz, Postmill, OpenPost, Mixpost) the full git file tree and the root dependency manifests were inspected. Security history was checked through public CVE / GHSA databases.

> **Limits of this audit.** No repository was built or run. Star counts, issue counts and dates are a snapshot from 2026-12-11 (`docs/research/repos-github-metadata-2026-12-11.csv`). Code quality was judged from structure, manifests and documentation, not from a line-by-line review.

---

## 1. Summary decision

| Question | Recommendation |
|---|---|
| Fork an existing social scheduler as the base? | **No (recommended).** Build our own core (modular monolith) on the requested stack. See §4 for the alternative (fork Postiz/Postmill and accept AGPL). **This is decision D-1 and needs Shoaib's confirmation.** |
| Video pipeline base | Our own Python FastAPI media service that calls **FFmpeg (CLI, LGPL build)**, **faster-whisper**, **PySceneDetect** and optionally **auto-editor**. Study **MakeMyClip/editor** and **OpenOrbitLabs/Vedit** (both MIT) for edit-decision-list design and retake detection. |
| Programmatic rendering (Remotion) | **Optional, not in the core.** Remotion's licence needs a paid Company License for for-profit organisations with more than 3 employees. Captions and overlays are done with FFmpeg + ASS subtitles instead. |
| n8n | **Do not embed.** Sustainable Use License forbids offering it as a service to others, and it had several critical RCE CVEs in 2026. Offer an outgoing webhook / public API so a client can connect *their own* n8n. |
| Comment/DM automation patterns | Learn from **laithnas/opendm** (MIT, trigger → conditions → actions engine). **PostStack** is Elastic License 2.0 → reference only, no code reuse. |

---

## 2. Evaluation matrix

Scores 1–5 (5 = best). *Fit* = how well it matches this project's needs. *Reuse* = how much code we can legally and practically reuse in a project whose licence is still undecided.

### 2.1 Social media management platforms

| Repo | Licence | Stars / open issues+PRs | Created / last push | Stack | Maturity | Fit | Reuse | Notes |
|---|---|---|---|---|---|---|---|---|
| gitroomhq/postiz-app | AGPL-3.0 | 43,532 / 224 | 2023-07 / 2026-12-11 | pnpm monorepo, Next.js, NestJS, Prisma + PostgreSQL, **Temporal**, ioredis, Mastra/LangChain/CopilotKit | 5 | 4 | 2 | ~36 provider classes (YouTube, Facebook, Instagram, Instagram standalone, LinkedIn + LinkedIn Page, X, Threads, Pinterest, TikTok + TikTok Business, GMB, …). Ships a **browser extension "for cookie-based platform authentication"** (`apps/extension`) → conflicts with our "no unauthorized automation" rule; must be excluded. Long CVE history (see §3). Uses Temporal, not BullMQ. |
| gitroomhq/postiz-agent | AGPL-3.0 (GitHub shows NOASSERTION; LICENSE file is AGPL-3.0) | 614 / 13 | 2026-02 / 2026-12-11 | TypeScript CLI + skills | 4 | 2 | 2 | Agent/CLI front-end for a Postiz server. Useful only if we run Postiz. |
| postmill-ai/postmill-app | AGPL-3.0 | 372 / **659** | 2026-07 / 2026-12-11 | Fork of Postiz: Next.js, NestJS, Prisma, **Inngest**, Redis | 3 | 4 | 2 | README says it "began as a fork of Postiz". Adds designer canvas, video timeline, 31 BYO-key AI providers, reply inbox. Still has `apps/extension`. Young project with a very large open issue/PR count. Depends on `@reaatech/*` packages from its original creator (supply-chain item to review). |
| getopenpost/openpost | AGPL-3.0-only | 1,051 / 4 | 2026-03 / 2026-12-10 | **Go** server + **Svelte** web, Bun/Turbo monorepo, PostgreSQL 17 | 4 | 3 | 1 | Clean, well-documented, has image + video editor, inbox, workspaces. Stack (Go/Svelte) does not match the requested Next.js/TypeScript stack. |
| inovector/mixpost | MIT (Lite) | 4,007 / 37 | 2022-07 / 2026-03-16 | Laravel package (PHP 8.2), Vue, Horizon | 3 | 2 | 2 | This repo is the *Lite* edition of a commercial product; "Lite features must remain distinct from Pro". No push for ~9 months. PHP stack. |
| jurczykpawel/poststack | **Elastic License 2.0** (not open source) | 19 / 3 | 2026-03 / 2026-12-10 | Next.js, Drizzle, worker | 2 | 3 | **0** | Good Meta comment→DM / inbox ideas and clear Meta access-level docs. ELv2 forbids providing it as a hosted service → no code reuse. |
| laithnas/opendm | MIT | 4 / 0 | 2026-09 / 2026-11-07 | Next.js, Prisma, worker | 1 (v0.1.0) | 3 | 3 | Instagram comment/DM automation engine (trigger → conditions → actions, queued worker, execution log). Small and new; reuse ideas, copy code only with review. |
| guilleermorojas/social-auto-engine | MIT | 0 / 0 | 2026-08 / 2026-08-11 | Python (FastAPI-style), MCP | 1 | 1 | 1 | Single-commit-day project, 0 stars, TikTok verification files committed in root. Approval queue concept only. |

### 2.2 Video editing and media

| Repo | Licence | Stars / open | Last push | Stack | Maturity | Fit | Reuse | Notes |
|---|---|---|---|---|---|---|---|---|
| FFmpeg/FFmpeg | LGPL-2.1+ (GPL-2+ if built with `--enable-gpl`, e.g. libx264) | 69,214 / 3 | 2026-12-11 | C | 5 | 5 | 5 (as CLI) | Core of the pipeline. Call it as an external binary; never link GPL parts into our code. |
| SYSTRAN/faster-whisper | MIT | 27,427 / 41 | 2026-11-25 | Python, CTranslate2 | 5 | 5 | 5 | Transcription with word timestamps, CPU (int8) or GPU (CUDA float16). |
| Breakthrough/PySceneDetect | BSD-3-Clause | 5,808 / 55 | 2026-12-05 | Python, OpenCV | 5 | 4 | 5 | Scene cuts for highlights, B-roll points and thumbnails. |
| WyattBlue/auto-editor | Unlicense (public domain) | 6,389 / 0 | 2026-12-08 | Nim | 5 | 4 | 5 | Silence / motion-based cutting; CLI. Rewritten in Nim, so call the binary rather than import it. |
| MakeMyClip/editor | MIT | 96 / 10 | 2026-12-11 | TypeScript, FFmpeg, whisper.cpp, MCP | 3 | 4 | 4 | Retake removal, transcript editing, captions, FCPXML/Resolve export, browser timeline. Best reference for an *editable* timeline and undoable edit steps. |
| OpenOrbitLabs/Vedit | MIT | 5 / 0 | 2026-11-13 | Python, FFmpeg | 1 | 4 | 4 | Edit decision list (`edl.json`), word-accurate cuts, filler-word removal, jump-cut punch-ins, platform presets. Very new. |
| metiutek/editorvideo-ai ("vedit", PyPI `vedit-mcp`) | MIT | 46 / 3 | 2026-11-27 | Python, browser NLE, MCP | 2 | 3 | 3 | Same "vedit" name as the repo above but a different project. AI-driven NLE with timeline UI. |
| notivn/AIEV | MIT | 168 / 11 | 2026-11-04 | TypeScript, HyperFrames (HTML + GSAP), **Remotion**, faster-whisper, Gemini | 2 | 3 | 2 | Kinetic typography and karaoke captions. Depends on Remotion → Remotion licence applies to anything reused. |
| remotion-dev/remotion | Remotion License (source-available, two-tier) | 78,930 / 191 | 2026-12-11 | React, TypeScript | 5 | 3 | 2 | Free for individuals, for-profit orgs with up to 3 employees, non-profits; Company License otherwise. |

### 2.3 Automation

| Repo | Licence | Stars / open | Last push | Fit | Reuse | Notes |
|---|---|---|---|---|---|---|
| n8n-io/n8n | Sustainable Use License (+ n8n Enterprise License for `.ee.` files) | 213,819 / 1,139 | 2026-12-11 | 2 | 0 (embed) | Fair-code, not open source. 2026 saw several critical RCE issues (e.g. CVE-2026-21858 "Ni8mare", CVE-2026-25049, CVE-2026-33660). Integrate only from the outside (webhooks / our public API). |

---

## 3. Security history of the platform candidates

Postiz (and, by inheritance, any fork that has not back-ported fixes) had a long run of public advisories in 2025–2026, including:

- Several **SSRF** issues through webhooks, RSS feeds, URL loaders and a Next.js middleware flaw (e.g. CVE-2026-34590, CVE-2026-34576, CVE-2026-40168, GHSA-89v5-38xr-9m4j).
- **Critical path traversal (CVE-2026-19264)** in the unauthenticated local-media route that could read environment variables (JWT secret, DB credentials); because session tokens never expired, an attacker could forge an admin session.
- **XSS → account takeover** (CVE-2026-40487, fixed 2.21.6).
- **Billing auth bypasses** (CVE-2026-48783, CVE-2026-48799, fixed 2.21.8).

These are not a reason to dismiss Postiz (the maintainers fixed them quickly), but they show which classes of bug a social media platform attracts. Each one is turned into a control in `SECURITY.md`.

---

## 4. Foundation options (decision D-1)

| Option | Pros | Cons |
|---|---|---|
| **A. Own core on the requested stack (recommended)** | Matches the spec exactly (Next.js + BullMQ + FastAPI). Strict tenant isolation (PostgreSQL row-level security) designed in from day one. You choose the licence (closed, MIT, or AGPL). Small codebase that one developer can understand. No cookie/browser-extension integrations to remove. | Every platform integration is written by us (one by one, starting with YouTube). Slower to reach "many platforms". |
| B. Fork Postiz (or Postmill) | ~36 integrations, calendar, analytics and AI features on day one. | Whole product must be **AGPL-3.0** and the source offered to every user who uses it over the network. Large codebase (Postiz ≈1,100 tracked files; Postmill ≈5,200). Temporal/Inngest instead of BullMQ. Multi-tenant isolation would have to be retro-fitted. Cookie-auth extension must be removed. Need to track upstream security fixes forever. |
| C. Run Postiz unmodified next to our app, talk to it through its public API | Fast access to many integrations; AGPL obligations stay inside Postiz. | Two products, two auth systems, two databases; tenant isolation and audit logs split across systems; harder vertical-slice testing. |

**Why A is recommended for you:** you work alone, you want to understand and own the code, and the first milestone only needs **one** platform. Option A lets the vertical slice work end-to-end quickly; more platforms are added in later milestones. Postiz/Postmill/OpenPost documentation stays useful as a *reference* for platform quirks (we read their docs; we do not copy AGPL code unless D-1 is changed to B).

---

## 5. What we reuse, and how

| Component | How it is used | Licence obligation |
|---|---|---|
| FFmpeg | Separate binary called by the media service | LGPL: ship licence + source offer if we distribute an FFmpeg binary in our Docker image; GPL if built with libx264 → see LICENSE-REPORT |
| faster-whisper (+ CTranslate2, Whisper weights) | Python library inside media service | MIT notices |
| PySceneDetect (+ OpenCV) | Python library | BSD-3 / Apache-2.0 notices |
| auto-editor | Optional binary for silence/motion cuts | none (Unlicense) |
| MakeMyClip/editor, OpenOrbitLabs/Vedit | Design reference; small code pieces may be copied with MIT notice | keep copyright notice in `THIRD-PARTY-NOTICES` |
| opendm | Design reference for the automation rule engine | MIT notice if code is copied |
| Postiz, Postmill, OpenPost, PostStack, n8n, Remotion | **Reference only** | none, as long as no code is copied |
