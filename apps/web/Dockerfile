# syntax=docker/dockerfile:1
# Build context: repository root (docker build -f apps/web/Dockerfile .)

FROM node:26-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.29.0
WORKDIR /repo

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @portfolio/web... --ignore-scripts

FROM deps AS build
COPY tsconfig.base.json ./
COPY apps/web apps/web
# The voice settings shared with the SIP bridge, whose package name is the token audience.
COPY config config
COPY apps/sip-bridge/package.json apps/sip-bridge/
# Static pages are rendered here, so this decides whether they show the browser phone. Secrets
# are never build arguments: the server reads those when it runs.
ARG VOICE_ENABLED=
ENV VOICE_ENABLED=${VOICE_ENABLED}
RUN pnpm --filter @portfolio/web build

FROM node:26-alpine AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=1000:1000 /repo/apps/web/.next/standalone ./
COPY --from=build --chown=1000:1000 /repo/apps/web/.next/static ./apps/web/.next/static
# Files served as is, such as the resume PDF. Standalone output leaves them out too.
COPY --from=build --chown=1000:1000 /repo/apps/web/public ./apps/web/public
USER 1000:1000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000/"]
CMD ["node", "apps/web/server.js"]
