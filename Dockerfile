# syntax=docker/dockerfile:1

# Images of the API and the web app, built from one stage that installs and builds the whole workspace once:
#   docker build --target api -t manuals-api .
#   docker build --target web -t manuals-web .
# Debian slim, not Alpine: @node-rs/argon2 ships prebuilt binaries for glibc.

ARG NODE_VERSION=24.22.3

FROM node:${NODE_VERSION}-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /repo
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
RUN pnpm --filter @manuals/shared build \
 && pnpm --filter @manuals/api build \
 && pnpm --filter @manuals/web build
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm --filter @manuals/api deploy --prod /deploy/api && pnpm --filter @manuals/web deploy --prod /deploy/web
# The build output of the web app without its cache. Turbopack reaches packages kept out of the bundle (pino) through
# links .next/node_modules/<package>-<hash> into the workspace's node_modules; they are re-pointed to the image's.
RUN cd apps/web/.next \
 && mkdir -p /deploy/web/.next \
 && cp -r BUILD_ID *.json server static /deploy/web/.next/ \
 && find node_modules -type l | while read -r link; do \
      mkdir -p "/deploy/web/.next/$(dirname "$link")"; \
      ln -s "/app/${link%-*}" "/deploy/web/.next/$link"; \
    done

# API with the ingestion worker; the same image applies the migrations: node scripts/migrate.mts
FROM node:${NODE_VERSION}-slim AS api
ENV NODE_ENV=production
ENV API_PORT=3001
ENV STORAGE_LOCAL_DIRECTORY=/data/uploads
WORKDIR /app
COPY --from=build --chown=node:node /deploy/api/package.json ./
COPY --from=build --chown=node:node /deploy/api/node_modules ./node_modules
COPY --from=build --chown=node:node /deploy/api/dist ./dist
COPY --from=build --chown=node:node /deploy/api/scripts ./scripts
COPY --from=build --chown=node:node /deploy/api/db ./db
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]

# Next.js server with the production dependencies of the web app. Not the standalone output: its file tracing misses
# the pino transports, which pino loads by name in a worker thread
FROM node:${NODE_VERSION}-slim AS web
ENV NODE_ENV=production
ENV PORT=3002
ENV HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /deploy/web/package.json ./
COPY --from=build --chown=node:node /deploy/web/node_modules ./node_modules
COPY --from=build --chown=node:node /deploy/web/.next ./.next
USER node
EXPOSE 3002
CMD ["node", "node_modules/next/dist/bin/next", "start"]
