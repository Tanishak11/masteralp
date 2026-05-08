import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("next/server", () => {
  class MockNextResponse extends Response {
    static json(body: unknown, init?: ResponseInit) {
      return new MockNextResponse(JSON.stringify(body), {
        ...init,
        headers: { "Content-Type": "application/json", ...init?.headers },
      });
    }
  }
  return { NextResponse: MockNextResponse };
});

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

let assertCronAuth: typeof import("@/lib/cron-auth").assertCronAuth;
let cronHandler: typeof import("@/lib/cron-auth").cronHandler;

beforeEach(async () => {
  // Reset module + env between tests so the mock secret can change.
  vi.resetModules();
  process.env.CRON_SECRET = "s3cret-token";
  const mod = await import("@/lib/cron-auth");
  assertCronAuth = mod.assertCronAuth;
  cronHandler = mod.cronHandler;
});

afterEach(() => {
  delete process.env.CRON_SECRET;
});

function makeReq(authHeader?: string): Request {
  const headers: Record<string, string> = {};
  if (authHeader !== undefined) headers["authorization"] = authHeader;
  return new Request("http://localhost/api/cron/test", { headers });
}

describe("assertCronAuth", () => {
  it("fails closed (500) when CRON_SECRET is unset in the environment", async () => {
    delete process.env.CRON_SECRET;
    vi.resetModules();
    const { assertCronAuth: fresh } = await import("@/lib/cron-auth");
    const result = fresh(makeReq("Bearer s3cret-token"));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(500);
  });

  it("returns 401 when the Authorization header is missing", () => {
    const result = assertCronAuth(makeReq());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });

  it("returns 401 when the bearer token is wrong", () => {
    const result = assertCronAuth(makeReq("Bearer not-the-token"));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });

  it("returns 401 when the header has the right prefix but a shorter token", () => {
    // Length-mismatch path — must still 401 without throwing.
    const result = assertCronAuth(makeReq("Bearer short"));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });

  it("succeeds with the exact bearer token", () => {
    const result = assertCronAuth(makeReq("Bearer s3cret-token"));
    expect(result.ok).toBe(true);
  });
});

describe("cronHandler", () => {
  it("rejects unauthorised requests before invoking the runner", async () => {
    const runner = vi.fn().mockResolvedValue({ ok: true });
    const handler = cronHandler("test", runner);
    const res = await handler(makeReq("Bearer wrong"));
    expect(res.status).toBe(401);
    expect(runner).not.toHaveBeenCalled();
  });

  it("runs the body and returns its JSON when authorised", async () => {
    const runner = vi.fn().mockResolvedValue({ updated: 7 });
    const handler = cronHandler("test", runner);
    const res = await handler(makeReq("Bearer s3cret-token"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ updated: 7 });
    expect(runner).toHaveBeenCalledOnce();
  });

  it("converts a thrown error in the runner into a 500", async () => {
    const runner = vi.fn().mockRejectedValue(new Error("boom"));
    const handler = cronHandler("test", runner);
    const res = await handler(makeReq("Bearer s3cret-token"));
    expect(res.status).toBe(500);
  });
});
