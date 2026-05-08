import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { rateLimit } from "@/lib/rate-limit";

describe("rateLimit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("allows requests within the limit", () => {
    const result = rateLimit("test-key-1", 3, 60_000);
    expect(result.success).toBe(true);
    expect(result.remaining).toBe(2);
  });

  it("decrements remaining count with each call", () => {
    const r1 = rateLimit("test-key-2", 3, 60_000);
    const r2 = rateLimit("test-key-2", 3, 60_000);
    const r3 = rateLimit("test-key-2", 3, 60_000);

    expect(r1.remaining).toBe(2);
    expect(r2.remaining).toBe(1);
    expect(r3.remaining).toBe(0);
  });

  it("rejects requests exceeding the limit", () => {
    for (let i = 0; i < 3; i++) {
      rateLimit("test-key-3", 3, 60_000);
    }
    const result = rateLimit("test-key-3", 3, 60_000);
    expect(result.success).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it("resets after window expires", () => {
    for (let i = 0; i < 3; i++) {
      rateLimit("test-key-4", 3, 1_000);
    }
    const blocked = rateLimit("test-key-4", 3, 1_000);
    expect(blocked.success).toBe(false);

    vi.advanceTimersByTime(1_100);

    const reset = rateLimit("test-key-4", 3, 1_000);
    expect(reset.success).toBe(true);
    expect(reset.remaining).toBe(2);
  });

  it("uses separate limits per key", () => {
    rateLimit("user-a", 1, 60_000);
    const blockedA = rateLimit("user-a", 1, 60_000);
    const allowedB = rateLimit("user-b", 1, 60_000);

    expect(blockedA.success).toBe(false);
    expect(allowedB.success).toBe(true);
  });

  it("returns a future resetAt timestamp", () => {
    const now = Date.now();
    const result = rateLimit("test-key-5", 10, 30_000);
    expect(result.resetAt).toBeGreaterThanOrEqual(now + 30_000);
  });
});

// ──────────────────────────────────────────────────────────────────
// Audit 2026-05 P0-13: synchronous rateLimit must fail closed in
// production when REDIS_URL is missing. The in-memory store gives
// false guarantees on multi-instance Cloud Run.
// ──────────────────────────────────────────────────────────────────

describe("rateLimit production fail-closed (P0-13)", () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origRedisUrl = process.env.REDIS_URL;

  beforeEach(() => {
    vi.useRealTimers();
  });

  afterEach(() => {
    process.env.NODE_ENV = origNodeEnv;
    if (origRedisUrl !== undefined) process.env.REDIS_URL = origRedisUrl;
    else delete process.env.REDIS_URL;
  });

  it("throws in production when REDIS_URL is missing", async () => {
    process.env.NODE_ENV = "production";
    delete process.env.REDIS_URL;
    vi.resetModules();
    const { rateLimit: prodRateLimit } = await import("@/lib/rate-limit");
    expect(() => prodRateLimit("prod:no-redis", 5, 60_000)).toThrow(
      /REDIS_URL/,
    );
  });

  it("does not throw in production when REDIS_URL is set", async () => {
    process.env.NODE_ENV = "production";
    process.env.REDIS_URL = "redis://localhost:6379";
    vi.resetModules();
    const { rateLimit: prodRateLimit } = await import("@/lib/rate-limit");
    expect(() =>
      prodRateLimit("prod:with-redis", 5, 60_000),
    ).not.toThrow();
  });

  it("never throws outside production (dev / test)", async () => {
    process.env.NODE_ENV = "test";
    delete process.env.REDIS_URL;
    vi.resetModules();
    const { rateLimit: testRateLimit } = await import("@/lib/rate-limit");
    expect(() =>
      testRateLimit("test:no-redis", 5, 60_000),
    ).not.toThrow();
  });
});
