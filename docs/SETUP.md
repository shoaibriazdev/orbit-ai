# Setup — local development (Windows) and production (Linux VPS)

## 0. Quick start on Windows (one command)

Open PowerShell in the project folder and run:

```powershell
cd $HOME\Documents\ai-social-os
powershell -ExecutionPolicy Bypass -File scripts\start-windows.ps1
```

It checks the tools, starts Docker + PostgreSQL + Valkey, creates `.env` with new secrets (first run only), installs packages, runs migrations and opens the 5 service windows and the dashboard. Run it again any time to start everything.

## 1. What you need

| Tool | Version | Windows install (PowerShell, run as normal user) |
|---|---|---|
| Node.js | 22 LTS | `winget install OpenJS.NodeJS.LTS` |
| Git | any recent | `winget install Git.Git` |
| Python | 3.11 or 3.12 | `winget install Python.Python.3.12` |
| FFmpeg | 6+ | `winget install Gyan.FFmpeg` |
| Docker Desktop (for PostgreSQL + Valkey) | latest | `winget install Docker.DockerDesktop` (needs WSL2: `wsl --install`, then restart) |

Check what is already installed: `powershell -ExecutionPolicy Bypass -File scripts\check-env.ps1`

> Without Docker you can install PostgreSQL 17 (`winget install PostgreSQL.PostgreSQL.17`) and Memurai/Valkey for Windows instead; set `DATABASE_ADMIN_URL`, `DATABASE_URL` and `REDIS_URL` to match.

## 2. Start the databases (Docker Desktop)

```powershell
docker run -d --name aisos-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 -v aisos-pg:/var/lib/postgresql/data postgres:17-alpine
docker run -d --name aisos-valkey -p 6379:6379 valkey/valkey:8-alpine
```

## 3. Configure and install

```powershell
cd $HOME\Documents\ai-social-os
copy .env.example .env
npm install
npm run secrets            # copy MASTER_KEY and DATABASE_APP_PASSWORD into .env
# In .env: COOKIE_SECURE=false for http://localhost; STORAGE_DIR=./data/storage
npm run migrate            # creates database "aisos", roles and tables
cd services\media; python -m pip install -r requirements.txt; cd ..\..
```

Keep `MASTER_KEY` safe and backed up: every stored API key and OAuth token is encrypted with it.

## 4. Run (five terminals)

```powershell
npm run dev:api                                   # Fastify API      http://127.0.0.1:4000
npm run dev:worker                                # Node background worker
npm run dev:web                                   # Dashboard        http://localhost:3000
cd services\media; python -m uvicorn app.main:app --port 8000      # media service
cd services\media; python -m app.worker                            # media queue worker
```

The media processes read `DATABASE_URL`, `REDIS_URL` and `STORAGE_DIR` from the environment — set them in that terminal (same values as `.env`, with `STORAGE_DIR` as an absolute path).

Open http://localhost:3000 to create the platform administrator. By default, owners and admins must enroll in **Settings → Security**. For password-only local development, set `REQUIRE_ADMIN_2FA=false` in the local `.env`, restart the API and reload the dashboard. First-time setup then opens Command Center. Existing authenticator enrollments still require a code at login. Keep the production setting enabled.

## 5. Tests

```powershell
docker run --rm -d --name aisos-test -p 127.0.0.1:55439:5432 -e POSTGRES_PASSWORD=postgres postgres:17-alpine
# Wait until docker exec aisos-test pg_isready succeeds. Tests change the cluster-wide app password.
npm test            # needs PostgreSQL + Valkey running; creates and resets a database named aisos_test
npm run typecheck
npm run build:web
docker stop aisos-test
cd services\media; .\.venv\Scripts\python -m pip install pytest httpx; .\.venv\Scripts\python -m pytest -q
```

## 6. Production (Linux VPS) — draft, verified in M7

1. Install Docker Engine + compose plugin.
2. `cp .env.example .env`, set `MASTER_KEY`, `POSTGRES_PASSWORD`, `DATABASE_APP_PASSWORD`, `COOKIE_SECURE=true`, `PUBLIC_BASE_URL=https://your-domain`, `AI_ALLOW_PRIVATE_ENDPOINTS=false` (unless Ollama runs on the same server).
3. `docker compose -f infra/docker-compose.yml --env-file .env up -d --build`
4. `docker compose -f infra/docker-compose.yml --env-file .env run --rm migrate`
5. Put TLS in front (Caddy or certbot for nginx). Never expose ports 4000, 5432, 6379 or 8000 publicly.
6. Back up the `pgdata` and `storage` volumes and the `.env` file (backup automation is an M7 task).

## YouTube read-only trial

Enable YouTube Data API v3, configure a test audience and register a Web client with http://localhost:3000/api/oauth/youtube/callback. Save credentials in Integrations. Choose a company in Connected Accounts, authorize a channel and check the audit log for social.connected and later social.refreshed with the worker running. Disconnect wipes local tokens. Revoke access separately in Google account settings.

## CPU preview from services/media on Windows

    .\.venv\Scripts\python -m app.edit input.mp4 preview-01 --model tiny.en --scenes --clean

Use trusted short clips and a new output directory. First use downloads model weights. Omit --model and --clean for silence cuts alone. Review intentional repetitions and center crops. edit.json uses source timings and words.srt uses edited timings. Audio is decoded in memory. Tested with FFmpeg 9 and desktop PySceneDetect. Fresh installs use the headless variant.
