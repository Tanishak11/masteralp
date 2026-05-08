FROM node:20-alpine AS base

FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

COPY package.json package-lock.json* ./
COPY prisma ./prisma/
RUN npm ci

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1

# 2026-05-08: lift Node's old-generation heap ceiling so `next build`
# uses the available worker RAM. Default heap is ~1.5 GB regardless of
# host memory. We're back on E2_HIGHCPU_8 (8 GB total) after the
# E2_HIGHCPU_32 quota refusal — leaving ~5 GB for Node and ~3 GB for
# the OS + v8 young gen. The post-compile TS pass is skipped via
# `next.config.ts → typescript.ignoreBuildErrors: true`, but the
# webpack pass alone benefits from the larger heap.
ENV NODE_OPTIONS="--max-old-space-size=5120"

RUN npx prisma generate
RUN npm run build

FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/src/generated ./src/generated

RUN mkdir .next
RUN chown nextjs:nodejs .next

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]

# ──────────────────────────────────────────────────────────────────────────
# migrator: lightweight image used by Cloud Run Jobs to apply Prisma
# migrations against either env's database from inside the VPC. Contains the
# Prisma CLI plus the schema + migration files. Built with
# `docker build --target migrator` in cloudbuild.yaml.
# ──────────────────────────────────────────────────────────────────────────
FROM base AS migrator
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/src/generated ./src/generated
COPY --from=builder /app/package.json ./package.json
# prisma.config.ts holds the datasource URL plumbing; without it Prisma
# refuses to deploy because schema.prisma has no inline url.
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json

ENV NODE_ENV=production

# Cloud Run Jobs wait on the exit code to determine success.
CMD ["npx", "prisma", "migrate", "deploy"]
