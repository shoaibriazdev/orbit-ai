# Dependency Licence Report

**Date:** 2026-12-11 · **Status:** planning (no dependencies installed yet)

> Not legal advice. This report lists what each licence asks for so decisions can be made early. Re-check every licence when the dependency is actually added (`pnpm licenses list`, `pip-licenses`) and before any commercial release.

## 1. The 18 audited repositories

| Repo | Licence (from LICENSE file) | Type | Can we copy code into a closed/commercial product? | Can we offer it to clients as a hosted service? |
|---|---|---|---|---|
| gitroomhq/postiz-app | AGPL-3.0 | Strong copyleft (network) | No (whole product would become AGPL) | Yes, but must offer full source to users |
| gitroomhq/postiz-agent | AGPL-3.0 | Strong copyleft | No | Same as above |
| postmill-ai/postmill-app | AGPL-3.0 | Strong copyleft | No | Same as above |
| getopenpost/openpost | AGPL-3.0-only | Strong copyleft | No | Same as above |
| inovector/mixpost | MIT (Lite edition of a commercial product) | Permissive | Yes, keep notice | Yes |
| jurczykpawel/poststack | Elastic License 2.0 | Source-available | Restricted | **No** (ELv2 forbids hosted/managed service) |
| laithnas/opendm | MIT | Permissive | Yes, keep notice | Yes |
| guilleermorojas/social-auto-engine | MIT | Permissive | Yes, keep notice | Yes |
| FFmpeg/FFmpeg | LGPL-2.1+; GPL-2+ when built with `--enable-gpl` | Weak copyleft / copyleft | Use as separate binary only | Yes |
| SYSTRAN/faster-whisper | MIT | Permissive | Yes | Yes |
| Breakthrough/PySceneDetect | BSD-3-Clause | Permissive | Yes | Yes |
| WyattBlue/auto-editor | Unlicense | Public domain | Yes | Yes |
| MakeMyClip/editor | MIT | Permissive | Yes, keep notice | Yes |
| metiutek/editorvideo-ai | MIT | Permissive | Yes, keep notice | Yes |
| OpenOrbitLabs/Vedit | MIT | Permissive | Yes, keep notice | Yes |
| notivn/AIEV | MIT (but depends on Remotion) | Permissive + Remotion terms | Only parts that do not need Remotion | Check Remotion terms |
| remotion-dev/remotion | Remotion License (two-tier) | Source-available | Free for individuals, for-profit orgs ≤ 3 employees, non-profits; Company License otherwise | Same condition |
| n8n-io/n8n | Sustainable Use License; `.ee.` files need n8n Enterprise License | Fair-code | Internal business use only | **No** (cannot offer n8n itself as a service to others) |

## 2. Planned stack (to be confirmed when installed)

| Dependency | Expected licence | Note |
|---|---|---|
| Next.js, React | MIT | — |
| Tailwind CSS | MIT | — |
| shadcn/ui (copied components) + Radix UI | MIT | Components are copied into the repo; keep notice |
| TypeScript | Apache-2.0 | — |
| Fastify | MIT | API server |
| Drizzle ORM | Apache-2.0 | Chosen over Prisma for simpler Postgres row-level-security sessions (see ARCHITECTURE) |
| Better Auth | MIT | Auth, organizations, 2FA — verify version and licence at install |
| BullMQ (Node) + `bullmq` (Python port) | MIT | Shared queue between Node workers and the Python media service |
| PostgreSQL | PostgreSQL License (permissive) | — |
| Redis 8 | Tri-licence RSALv2 / SSPLv1 / AGPLv3 | Fine for self-hosting unmodified. If that is a concern, **Valkey (BSD-3-Clause)** is a drop-in alternative → default in docker-compose |
| S3-compatible storage | MinIO is AGPL-3.0; check current community-edition distribution status before choosing | Alternatives: SeaweedFS (Apache-2.0), or a hosted S3 (Cloudflare R2, Backblaze B2, AWS S3) |
| FastAPI, Uvicorn, Pydantic | MIT / BSD-3 | Media service |
| OpenCV (via PySceneDetect) | Apache-2.0 | — |
| Nginx | BSD-2-Clause | Reverse proxy |
| Anthropic / Google GenAI SDKs | MIT / Apache-2.0 (verify) | API usage is billed separately by each provider |

## 3. Rules for this project

1. **No AGPL, ELv2, SUL or Remotion code is copied** while decision D-1 is "own core". Reading their docs for platform behaviour is fine.
2. **FFmpeg** runs as a separate process. The Docker image uses an **LGPL build by default**. H.264 encoding with libx264 makes the binary GPL; that is acceptable for a self-hosted system, but if Docker images are ever **distributed** to clients, the GPL source-offer duty applies. Alternative: hardware encoders (NVENC/QSV) or openh264 — decide in M3.
3. Every copied MIT/BSD snippet gets an entry in `THIRD-PARTY-NOTICES.md` with repo, commit, file and licence.
4. CI runs a licence checker and **fails the build** on AGPL/GPL/SSPL/ELv2/SUL packages that are not on the allow-list.
5. AI model terms: Claude, Gemini and any local model (e.g. Llama, Qwen) each have their own usage policy and output terms; the platform shows which provider produced each piece of content.
6. Music, B-roll and stock images must come from sources whose licence allows commercial social media use; the licence and source URL are stored with each media asset.
