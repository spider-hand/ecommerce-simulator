FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202

WORKDIR /app
RUN chown node:node /app && corepack enable

USER node

COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=node:node apps/commerce/package.json apps/commerce/
COPY --chown=node:node apps/analytics/package.json apps/analytics/
COPY --chown=node:node apps/web/package.json apps/web/

RUN pnpm install --frozen-lockfile

COPY --chown=node:node tsconfig.base.json ./
COPY --chown=node:node apps/ apps/
