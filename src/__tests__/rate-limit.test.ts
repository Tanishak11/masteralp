import { describe, it, expect, beforeEach, vi } from "vitest";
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
