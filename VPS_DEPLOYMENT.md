# Run Orbit AI on a Linux server

The server needs Docker with the compose plugin, 4 GB of memory, 15 GB of free space and a domain name that points to it.
Orbit listens on `127.0.0.1:8080` only. Your existing web server adds HTTPS, so other websites on the same server keep working.

1. Copy the project to the server, without `data`, `node_modules` and `.env`.
2. Make the settings file: `cp .env.example .env && chmod 600 .env`. Then set:

   | Setting | Value |
   |---|---|
   | `MASTER_KEY` | Output of `openssl rand -base64 32`. To move an existing Orbit, use its old key |
   | `POSTGRES_PASSWORD`, `DATABASE_APP_PASSWORD` | Two different outputs of `openssl rand -hex 24` |
   | `COOKIE_SECURE` | `true` |
   | `REQUIRE_ADMIN_2FA` | `true` |
   | `PUBLIC_BASE_URL` | `https://orbit.your-domain.com` |
   | `AI_ALLOW_PRIVATE_ENDPOINTS` | `false` |

3. Build and prepare the database:
   ```bash
   docker compose build
   docker compose run --rm migrate
   docker compose up -d
   ```
4. Check it: `curl http://127.0.0.1:8080/api/health` must show `"ok":true`.
5. Point your web server at it. Example for nginx:
   ```nginx
   server {
     server_name orbit.your-domain.com;
     client_max_body_size 2100m;
     location / {
       proxy_pass http://127.0.0.1:8080;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_request_buffering off;
       proxy_read_timeout 600s;
     }
   }
   ```
   Then run `certbot --nginx -d orbit.your-domain.com`.
6. Open the address **at once** and create your account. The first visitor becomes the owner.
7. Add the companies: `docker compose run --rm migrate node --import tsx scripts/seed/run.ts`

## Backup on the server
```bash
docker compose exec -T postgres pg_dump -U postgres -Fc aisos > aisos-$(date +%F).dump
docker compose run --rm -T --no-deps api tar -c -C /data storage > files-$(date +%F).tar
```
Keep copies on another computer, together with `.env`.

## Update
Make a backup, copy the new code, then repeat step 3. Never open ports 5432, 6379, 4000 or 8000 to the internet.
