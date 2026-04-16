import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

async function checkDatabase() {
  const start = Date.now();
  try {
    await db.$queryRawUnsafe("SELECT 1");
    return { status: "connected" as const, latencyMs: Date.now() - start };
  } catch {
    return { status: "disconnected" as const };
  }
}

async function checkRedis() {
  if (!process.env.REDIS_URL) {
    return { status: "not_configured" as const };
  }
  const start = Date.now();
  try {
    const { default: Redis } = await import("ioredis");
    // Short-lived client just for the ping — we don't reuse the rate-limiter
    // client because health checks shouldn't hold a connection open.
    const client = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      connectTimeout: 2000,
    });
    try {
      await client.connect();
      await client.ping();
      return { status: "connected" as const, latencyMs: Date.now() - start };
    } finally {
      client.disconnect();
    }
  } catch {
    return { status: "error" as const, latencyMs: Date.now() - start };
  }
}

async function checkStorage() {
  const provider = process.env.STORAGE_PROVIDER ?? "local";
  const start = Date.now();
  try {
    const storage = getStorage();
    const testPath = `.health-check-${Date.now()}`;
    const testData = Buffer.from("ok");
    await storage.save(testPath, testData, "text/plain");
    const read = await storage.read(testPath);
    await storage.delete(testPath);
    const ok = read.toString() === "ok";
    return {
      status: ok ? ("ok" as const) : ("degraded" as const),
      provider,
      latencyMs: Date.now() - start,
    };
  } catch {
    return { status: "error" as const, provider, latencyMs: Date.now() - start };
  }
}

function getAiStatus() {
  const providers: Record<string, boolean> = {};
  if (process.env.GEMINI_API_KEY) providers.gemini = true;
  if (process.env.ANTHROPIC_API_KEY) providers.anthropic = true;
  if (process.env.OPENAI_API_KEY) providers.openai = true;
  return {
    configured: Object.keys(providers).length > 0,
    providers,
  };
}

export async function GET() {
  const [dbResult, storageResult, redisResult] = await Promise.all([
    checkDatabase(),
    checkStorage(),
    checkRedis(),
  ]);

  const ai = getAiStatus();

  // Liveness gates on DB + storage only. Redis being down doesn't take the
  // service offline (Cloud Run probe stays green) — but in production a
  // configured-but-unreachable Redis is logged loudly so Sentry alerts fire.
  // AI provider is informational; we don't ping paid APIs from a healthcheck.
  const healthy = dbResult.status === "connected" && storageResult.status !== "error";

  const body = {
    status: healthy ? "healthy" : "unhealthy",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    db: dbResult,
    storage: storageResult,
    redis: redisResult,
    ai,
  };

  if (!healthy) {
    logger.error("Health check failed", { db: dbResult, storage: storageResult, redis: redisResult });
  } else if (
    process.env.NODE_ENV === "production" &&
    redisResult.status === "error"
  ) {
    logger.error("Health check: Redis configured but unreachable in production", { redis: redisResult });
  }

  return NextResponse.json(body, { status: healthy ? 200 : 503 });
}
