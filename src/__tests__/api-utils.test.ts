import { describe, it, expect, vi, beforeAll } from "vitest";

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

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

let apiError: typeof import("@/lib/api-utils").apiError;
let unauthorized: typeof import("@/lib/api-utils").unauthorized;
let forbidden: typeof import("@/lib/api-utils").forbidden;
let notFound: typeof import("@/lib/api-utils").notFound;
let tooManyRequests: typeof import("@/lib/api-utils").tooManyRequests;

beforeAll(async () => {
  const mod = await import("@/lib/api-utils");
  apiError = mod.apiError;
  unauthorized = mod.unauthorized;
  forbidden = mod.forbidden;
  notFound = mod.notFound;
  tooManyRequests = mod.tooManyRequests;
});

describe("API error utilities", () => {
  it("apiError creates a JSON response with the given status", async () => {
    const res = apiError("bad input", 400);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("bad input");
  });

  it("apiError defaults to 400", async () => {
    const res = apiError("oops");
    expect(res.status).toBe(400);
  });

  it("unauthorized returns 401", async () => {
    const res = unauthorized();
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  it("forbidden returns 403", async () => {
    const res = forbidden();
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("Forbidden");
  });

  it("forbidden accepts a custom message", async () => {
    const res = forbidden("Not allowed");
    const body = await res.json();
    expect(body.error).toBe("Not allowed");
  });

  it("notFound returns 404", async () => {
    const res = notFound();
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe("Not found");
  });

  it("tooManyRequests returns 429", async () => {
    const res = tooManyRequests();
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toBe("Too many requests");
  });
});
