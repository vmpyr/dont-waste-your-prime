# syntax=docker/dockerfile:1
# Multi-stage: deps (pnpm install) -> build (turbo) -> runtime (prod deps only).
# dist bundles @prime/* (esbuild for the server, vite for the web), so the
# runtime only carries the server's external npm deps + the built artifacts.

FROM node:26-trixie-slim AS deps
RUN npm install -g pnpm@12.9.0
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc tsconfig.base.json turbo.json ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/core/package.json packages/core/package.json
COPY e2e/package.json e2e/package.json
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm build
# Prod-only dependency tree for the server (dev deps + e2e excluded).
RUN pnpm --filter @prime/server --prod deploy /out

FROM node:26-trixie-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends tini wget \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Deploy output is the server package tree (prod deps only) at /out.
COPY --from=build /out/package.json ./apps/server/package.json
COPY --from=build /out/node_modules ./apps/server/node_modules
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY docker-entrypoint.sh /usr/local/bin/prime-entrypoint
RUN printf '#!/bin/sh\nexec node /app/apps/server/dist/cli.js "$@"\n' > /usr/local/bin/prime \
    && chmod +x /usr/local/bin/prime /usr/local/bin/prime-entrypoint \
    # node:26-trixie-slim ships the `node` user with uid 1000 — rename it to `prime`.
    && groupmod --new-name prime node \
    && usermod --login prime node \
    && install -d -m 0700 -o prime -g prime /data
ENV NODE_ENV=production PRIME_DATA_DIR=/data PRIME_PORT=8080
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://localhost:8080/healthz || exit 1
ENTRYPOINT ["tini", "--", "/usr/local/bin/prime-entrypoint"]
CMD ["prime", "serve"]