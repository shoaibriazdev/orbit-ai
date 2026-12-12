# AI Social OS

Proprietary, self-hosted, multi-company AI digital marketing operating system.
© Shoaib Riaz. All rights reserved. Closed source — do not distribute.

**Status:** Milestone 1 (foundation) complete and tested. M2 read-only YouTube trial implemented. Live validation pending. See [docs/TASKS.md](docs/TASKS.md) for the status of every feature.

## Stack
Next.js 15 dashboard · Fastify 5 API · Node BullMQ worker · Python FastAPI media service (FFmpeg) · PostgreSQL with row-level security · Redis/Valkey · Docker Compose for production.

## Start here
- Local setup on Windows and VPS deployment: [docs/SETUP.md](docs/SETUP.md)
- API: [docs/API.md](docs/API.md)

## Documents
| Document | Purpose |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design and decision log |
| [docs/SECURITY.md](docs/SECURITY.md) | Threats and controls |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Milestones and status |
| [docs/TASKS.md](docs/TASKS.md) | Feature status: implemented / tested / blocked / pending |
| [docs/REPOSITORY-AUDIT.md](docs/REPOSITORY-AUDIT.md) | Evaluation of 18 reference repositories |
| [docs/LICENSE-REPORT.md](docs/LICENSE-REPORT.md) | Licences of reference repos and dependencies |

## Layout
```
apps/api        Fastify API (auth, companies, knowledge, media, AI, audit)
apps/web        Next.js dashboard
apps/worker     Node background jobs
packages/core   crypto, passwords, TOTP, permissions, SSRF guard, platform catalogue
packages/db     SQL migrations (RLS), tenant helper, audit log
packages/ai     Claude / Gemini / OpenAI / DeepSeek / Ollama / compatible adapters + fallback router
services/media  Python media service (ffprobe now; full video pipeline in M3)
infra/          Docker Compose, Dockerfiles, nginx
```
