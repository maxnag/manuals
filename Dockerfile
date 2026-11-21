# syntax=docker/dockerfile:1

# Images of the API and the web app:
#   docker build --target api -t manuals-api .
#   docker build --target web -t manuals-web .
# Debian slim, not Alpine: @node-rs/argon2 ships prebuilt binaries for glibc.
# Layers go from the least to the most often changed: the production dependencies are installed from the manifests
# alone, so a release that changes only code (or only the version) reuses their layer, and a server pulls only the code.

ARG NODE_VERSION=24.22.3

FROM node:${NODE_VERSION}-slim AS pnpm
# Fail a RUN on any failed command, including the left side of a pipe and a command inside a loop.
SHELL ["/bin/bash", "-eo", "pipefail", "-c"]
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /repo

# The manifests with the version zeroed: a release raises the version of every package.json, and that alone must not
# invalidate the dependency layers below. The images take the real package.json from the build stage.
FROM node:${NODE_VERSION}-slim AS manifests
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN node -e 'const fs = require("node:fs"); for (const file of process.argv.slice(1)) { \
      const manifest = JSON.parse(fs.readFileSync(file, "utf8")); manifest.version = "0.0.0"; \
      fs.writeFileSync(file, JSON.stringify(manifest, null, 2)); }' \
      package.json apps/api/package.json apps/web/package.json packages/shared/package.json

# Production dependencies of each app, without what only a compiler or a debugger reads: source maps, type
# declarations and TypeScript sources (no package here has a .ts entry point). The web app also drops the SWC
# compiler of Next.js: next build uses it, next start does not.
FROM pnpm AS deps
COPY --from=manifests /repo ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter @manuals/api deploy --prod /deploy/api \
 && pnpm --filter @manuals/web deploy --prod /deploy/web
RUN find /deploy -type f \( -name '*.map' -o -name '*.ts' -o -name '*.mts' -o -name '*.cts' \) -delete \
 && rm -rf /deploy/web/node_modules/.pnpm/@next+swc-*

FROM pnpm AS build
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
# Declarations and source maps of the compiled code are dropped once the web app, which type-checks against the
# declarations of the shared package, is built: nothing reads them at runtime (node runs without --enable-source-maps).
RUN pnpm --filter @manuals/shared build \
 && pnpm --filter @manuals/api build \
 && pnpm --filter @manuals/web build \
 && find apps/api/dist packages/shared/dist -type f \( -name '*.map' -o -name '*.d.ts' \) -delete
# The build output of the web app without its cache and its source maps (next start reads none). Turbopack reaches packages kept out of the bundle (pino) through
# links .next/node_modules/<package>-<hash> into the workspace's node_modules; they are re-pointed to the image's.
# The pipe fails as a whole: this stage inherits SHELL with pipefail from the pnpm stage, which hadolint does not follow.
WORKDIR /repo/apps/web/.next
# hadolint ignore=DL4006
RUN mkdir -p /deploy/web/.next \
 && cp -r BUILD_ID ./*.json server static /deploy/web/.next/ \
 && find /deploy/web/.next -type f -name '*.map' -delete \
 && find node_modules -type l | while read -r link; do \
      mkdir -p "/deploy/web/.next/$(dirname "$link")"; \
      ln -s "/app/${link%-*}" "/deploy/web/.next/$link"; \
    done

# Base of both runtime images: Node.js without the package managers of the official image (npm, npx, corepack, yarn).
# Nothing runs them at runtime, and the dependencies bundled in npm carry most of the image's fixable vulnerabilities.
# The files stay in the base layer below (a removal only hides them), so this does not make the image smaller.
FROM node:${NODE_VERSION}-slim AS runtime
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-v* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
ENV NODE_ENV=production
WORKDIR /app

# API with the ingestion worker; the same image applies the migrations: node scripts/migrate.mts.
# @manuals/shared is copied into node_modules by the deploy without its build output; it comes from the build stage.
FROM runtime AS api
ENV API_PORT=3001
ENV STORAGE_LOCAL_DIRECTORY=/data/uploads
RUN mkdir -p /data/uploads && chown node:node /data/uploads
COPY --from=deps --chown=node:node /deploy/api/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/packages/shared/dist ./node_modules/@manuals/shared/dist
COPY --from=build --chown=node:node /repo/apps/api/package.json ./
COPY --from=build --chown=node:node /repo/apps/api/scripts ./scripts
COPY --from=build --chown=node:node /repo/apps/api/db ./db
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
# Numeric, so Kubernetes runAsNonRoot can verify it: the node user of the official image is 1000:1000.
USER 1000:1000
EXPOSE 3001
CMD ["node", "dist/main.js"]

# Next.js server with the production dependencies of the web app. Not the standalone output: its file tracing misses
# the pino transports, which pino loads by name in a worker thread
FROM runtime AS web
ENV PORT=3002
ENV HOSTNAME=0.0.0.0
COPY --from=deps --chown=node:node /deploy/web/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/packages/shared/dist ./node_modules/@manuals/shared/dist
COPY --from=build --chown=node:node /repo/apps/web/package.json ./
COPY --from=build --chown=node:node /deploy/web/.next ./.next
COPY --from=build --chown=node:node /repo/apps/web/public ./public
USER 1000:1000
EXPOSE 3002
CMD ["node", "node_modules/next/dist/bin/next", "start"]
