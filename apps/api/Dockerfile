# node:20-alpine foi trocado por node:20-bookworm-slim (Debian) nas duas etapas:
# o Chromium que o Playwright usa (Task 9, buscador de modelos) exige glibc,
# que o Alpine (musl) não fornece — sem isso o Playwright falha silenciosamente
# ao abrir o navegador headless.
FROM node:20-bookworm-slim AS builder
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
COPY pnpm-workspace.yaml package.json ./
COPY pnpm-lock.yaml ./
COPY packages/core/package.json packages/core/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile
COPY packages/core packages/core
COPY apps/api apps/api
RUN pnpm --filter @fatia-certa/core build
RUN pnpm --filter @fatia-certa/api build

FROM node:20-bookworm-slim
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
COPY --from=builder /repo ./
# Playwright installation runs here, not in the builder stage, because apt deps and the browser cache
# live outside /repo and would otherwise be lost when only /repo is copied into this final image.
# Using `pnpm --filter @fatia-certa/api exec playwright` (instead of plain `npx playwright`) resolves the
# `playwright` binary already installed in apps/api's node_modules (pinned to ^1.48.0 in apps/api/package.json)
# instead of npx fetching playwright@latest from the registry — which would install a DIFFERENT Chromium
# revision than the one the lockfile-pinned version running in the app actually looks for at runtime.
RUN pnpm --filter @fatia-certa/api exec playwright install --with-deps chromium
ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
