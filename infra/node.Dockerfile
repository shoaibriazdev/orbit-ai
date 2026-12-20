# API + worker + migrations image (not yet verified — see docker-compose.yml header)
FROM node:22-bookworm-slim
# FFmpeg makes the carousel videos.
RUN apt-get update && apt-get -o Acquire::Retries=5 install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/ai/package.json packages/ai/
COPY packages/design/package.json packages/design/
COPY packages/engine/package.json packages/engine/
RUN npm ci --omit=dev
RUN npm install --no-save tsx@4
COPY packages packages
COPY apps/api apps/api
COPY apps/worker apps/worker
COPY scripts/seed scripts/seed
RUN mkdir -p /data/storage && chown node /data/storage
USER node
