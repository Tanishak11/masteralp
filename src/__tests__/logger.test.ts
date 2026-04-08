import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

describe("logger", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("logs info messages to console.log", async () => {
    process.env.LOG_LEVEL = "info";
    process.env.NODE_ENV = "test";
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { logger } = await import("@/lib/logger");
    logger.info("test message");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toContain("INFO");
    expect(spy.mock.calls[0][0]).toContain("test message");
  });

  it("logs error messages to console.error", async () => {
    process.env.LOG_LEVEL = "info";
    process.env.NODE_ENV = "test";
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { logger } = await import("@/lib/logger");
    logger.error("something broke", { code: 500 });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toContain("ERROR");
    expect(spy.mock.calls[0][0]).toContain("something broke");
  });

  it("logs warn messages to console.warn", async () => {
    process.env.LOG_LEVEL = "debug";
    process.env.NODE_ENV = "test";
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { logger } = await import("@/lib/logger");
    logger.warn("careful");
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("suppresses debug when LOG_LEVEL is info", async () => {
    process.env.LOG_LEVEL = "info";
    process.env.NODE_ENV = "test";
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { logger } = await import("@/lib/logger");
    logger.debug("hidden");
    expect(spy).not.toHaveBeenCalled();
  });

  it("outputs JSON in production mode", async () => {
    process.env.LOG_LEVEL = "info";
    process.env.NODE_ENV = "production";
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { logger } = await import("@/lib/logger");
    logger.info("structured", { userId: "123" });
    const output = spy.mock.calls[0][0] as string;
    const parsed = JSON.parse(output);
    expect(parsed.severity).toBe("INFO");
    expect(parsed.message).toBe("structured");
    expect(parsed.userId).toBe("123");
    expect(parsed.timestamp).toBeDefined();
  });

  it("includes metadata in development format", async () => {
    process.env.LOG_LEVEL = "info";
    process.env.NODE_ENV = "test";
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { logger } = await import("@/lib/logger");
    logger.info("with meta", { action: "test" });
    const output = spy.mock.calls[0][0] as string;
    expect(output).toContain('"action":"test"');
  });
});
