# syntax=docker/dockerfile:1
# =============================================================================
# Finly Frontend — Fast Cached Production Dockerfile (Node 22 + Next.js 15)
# =============================================================================

FROM node:22-slim AS builder
WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
ENV DOCKER_BUILD=1
# Prevent OOM swap thrashing on shared VPS during webpack build
ENV NODE_OPTIONS="--max-old-space-size=1536"

# 1. Install dependencies first (cached unless package*.json changes)
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=finly-npm-frontend,target=/root/.npm \
    npm ci --no-audit --no-fund

# 2. Build-time public vars AFTER npm ci so env changes never re-run npm ci
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_API_URL=/api
ARG NEXT_PUBLIC_SITE_URL=https://finly.lynnks.com.bo
ARG NEXT_PUBLIC_SUPPORT_WHATSAPP=59157783514

ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SUPPORT_WHATSAPP=$NEXT_PUBLIC_SUPPORT_WHATSAPP

# 3. Copy source and build with persistent Next.js webpack cache mount!
COPY . .
RUN --mount=type=cache,id=finly-next-cache,target=/app/.next/cache \
    npm run build

# -----------------------------------------------------------------------------
# Slim Production Runtime Image
# -----------------------------------------------------------------------------
FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

USER node

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
