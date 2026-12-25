# syntax=docker/dockerfile:1
# Build context: repository root (docker build -f apps/sip-bridge/Dockerfile .)
# Node runs the TypeScript sources as they are (type stripping), so there is no build step.

FROM node:26-alpine AS deps
RUN npm install -g pnpm@12.29.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/sip-bridge/package.json apps/sip-bridge/
RUN pnpm install --frozen-lockfile --prod --filter @portfolio/sip-bridge --ignore-scripts

FROM node:26-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /repo
# pnpm links each package's node_modules into the root store, so both keep their places.
COPY --from=deps /repo/node_modules ./node_modules
COPY --from=deps /repo/apps/sip-bridge/node_modules ./apps/sip-bridge/node_modules
COPY apps/sip-bridge/package.json apps/sip-bridge/
COPY apps/sip-bridge/src apps/sip-bridge/src
# The voice settings shared with the site, whose package name is the token issuer.
COPY config config
COPY apps/web/package.json apps/web/
WORKDIR /repo/apps/sip-bridge
USER 1000:1000
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
CMD ["node", "src/main.ts"]
