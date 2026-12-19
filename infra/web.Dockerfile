# Next.js dashboard image (not yet verified — see docker-compose.yml header)
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/ai/package.json packages/ai/
COPY packages/design/package.json packages/design/
COPY packages/engine/package.json packages/engine/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
RUN npm ci
COPY packages/core packages/core
COPY packages/design packages/design
COPY apps/web apps/web
# The API address is fixed when the dashboard is built.
ARG API_ORIGIN=http://api:4000
ENV API_ORIGIN=$API_ORIGIN
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm -w @aisos/web run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/apps/web apps/web
COPY --from=build /app/packages packages
WORKDIR /app/apps/web
USER node
CMD ["npx", "--no-install", "next", "start", "-p", "3000"]
