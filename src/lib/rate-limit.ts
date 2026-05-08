import { logger } from "@/lib/logger";

interface RateLimitResult {
  success: boolean;
  remaining: number;
  resetAt: number;
}

// ── In-memory store (always available, single-instance) ─────────────

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

const CLEANUP_INTERVAL = 60_000;
let lastCleanup = Date.now();

function cleanup() {
  const now = Date.now();
  if (now - lastCleanup < CLEANUP_INTERVAL) return;
  lastCleanup = now;
  for (const [key, value] of rateLimitMap) {
    if (value.resetAt < now) rateLimitMap.delete(key);
  }
}

function memoryCheck(key: string, limit: number, windowMs: number): RateLimitResult {
  cleanup();
  const now = Date.now();
  const entry = rateLimitMap.get(key);

  if (!entry || entry.resetAt < now) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return { success: true, remaining: limit - 1, resetAt: now + windowMs };
  }

  entry.count += 1;

  if (entry.count > limit) {
    return { success: false, remaining: 0, resetAt: entry.resetAt };
  }

  return { success: true, remaining: limit - entry.count, resetAt: entry.resetAt };
}

/**
 * Synchronous rate limiter using an in-memory store.
 * Works for single-instance deployments. In production it now refuses
 * to silently provide false guarantees on multi-instance Cloud Run
 * (audit 2026-05, P0-13): callers must migrate to {@link rateLimitAsync}
 * so we can use Redis if it's available.
 *
 * Tests and dev (NODE_ENV !== "production") still hit the in-memory
 * store, so unit tests remain fast.
 */
export function rateLimit(
  key: string,
  limit: number = 60,
  windowMs: number = 60_000
): RateLimitResult {
  if (process.env.NODE_ENV === "production" && !process.env.REDIS_URL) {
    throw new Error(
      "rateLimit() called in production without REDIS_URL. Use rateLimitAsync() with Redis, or scale to --max-instances=1.",
    );
  }
  return memoryCheck(key, limit, windowMs);
}

// ── Redis-backed async rate limiter (multi-instance safe) ───────────

const isProduction = process.env.NODE_ENV === "production";

if (isProduction && !process.env.REDIS_URL) {
  // Loud at module load so it shows up in Cloud Run startup logs and Sentry.
  // We still crash on first call below — this is just the early warning.
  logger.error(
    "FATAL CONFIG: REDIS_URL is not set in production. MasterAlp runs on Cloud Run with up to 3 instances; in-memory rate limiting cannot enforce limits across instances. Set REDIS_URL or shrink to --max-instances=1."
  );
}

let redisClient: import("ioredis").default | null = null;
let redisConnecting = false;
let redisFailed = false;

async function getRedisClient(): Promise<import("ioredis").default | null> {
  if (!process.env.REDIS_URL) return null;
  if (redisFailed) return null;
  if (redisClient) return redisClient;

  if (redisConnecting) return null;
  redisConnecting = true;

  try {
    const { default: Redis } = await import("ioredis");
    const client = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      connectTimeout: 3000,
    });
    client.on("error", (err) => {
      logger.error("Redis rate-limit connection error", { error: String(err) });
    });
    await client.connect();
    redisClient = client;
    logger.info("Rate limiting: Redis connected");
    return client;
  } catch (err) {
    logger.warn("Rate limiting: Redis unavailable, using memory-only", { error: String(err) });
    redisFailed = true;
    return null;
  } finally {
    redisConnecting = false;
  }
}

async function redisCheck(
  client: import("ioredis").default,
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  const redisKey = `rl:${key}`;
  const now = Date.now();

  const results = await client
    .multi()
    .incr(redisKey)
    .pttl(redisKey)
    .exec();

  const count = (results?.[0]?.[1] as number) ?? 1;
  const ttl = (results?.[1]?.[1] as number) ?? -1;

  if (ttl < 0) {
    await client.pexpire(redisKey, windowMs);
  }

  const resetAt = now + (ttl > 0 ? ttl : windowMs);

  if (count > limit) {
    return { success: false, remaining: 0, resetAt };
  }

  return { success: true, remaining: limit - count, resetAt };
}

/**
 * Async rate limiter that uses Redis when REDIS_URL is set,
 * with automatic fallback to in-memory.
 *
 * Use this in route handlers that need multi-instance rate limiting:
 * ```
 * const { success } = await rateLimitAsync(`register:${ip}`, 5, 60_000);
 * if (!success) return tooManyRequests();
 * ```
 */
export async function rateLimitAsync(
  key: string,
  limit: number = 60,
  windowMs: number = 60_000
): Promise<RateLimitResult> {
  try {
    const client = await getRedisClient();
    if (client) {
      return await redisCheck(client, key, limit, windowMs);
    }
  } catch (err) {
    logger.warn("Redis rate-limit check failed, using memory fallback", { error: String(err) });
  }

  // In production we refuse to silently fall back to in-memory limiting.
  // Multi-instance Cloud Run means the in-memory store gives false guarantees
  // (one instance allows what another denied). Throwing here surfaces the
  // misconfiguration as a 500 + Sentry alert on the first rate-limited route
  // hit, instead of letting auth/register/etc. quietly bypass throttling.
  if (isProduction) {
    throw new Error(
      "Rate limiter requires Redis in production. Set REDIS_URL on the Cloud Run service."
    );
  }

  return memoryCheck(key, limit, windowMs);
}
