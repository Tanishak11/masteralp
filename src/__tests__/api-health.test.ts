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

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("@/lib/db", () => ({
  db: {
    $queryRawUnsafe: vi.fn().mockResolvedValue([{ "?column?": 1 }]),
  },
}));

const mockStorage = {
  save: vi.fn().mockResolvedValue(undefined),
  read: vi.fn().mockResolvedValue(Buffer.from("ok")),
  delete: vi.fn().mockResolvedValue(undefined),
};
vi.mock("@/lib/storage", () => ({
  getStorage: () => mockStorage,
}));

let GET: typeof import("@/app/api/health/route").GET;

beforeAll(async () => {
  const mod = await import("@/app/api/health/route");
  GET = mod.GET;
});

describe("GET /api/health", () => {
  it("returns healthy when database is reachable", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("healthy");
    expect(body.db.status).toBe("connected");
    expect(typeof body.db.latencyMs).toBe("number");
    expect(typeof body.uptime).toBe("number");
  });

  it("returns unhealthy when database is unreachable", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.$queryRawUnsafe).mockRejectedValueOnce(new Error("connection refused"));

    const res = await GET();
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.status).toBe("unhealthy");
    expect(body.db.status).toBe("disconnected");
  });

  it("includes a timestamp", async () => {
    const res = await GET();
    const body = await res.json();
    expect(body.timestamp).toBeDefined();
    expect(new Date(body.timestamp).getTime()).not.toBeNaN();
  });

  it("reports storage status", async () => {
    const res = await GET();
    const body = await res.json();
    expect(body.storage).toBeDefined();
    expect(body.storage.status).toBe("ok");
  });

  it("reports AI provider status", async () => {
    const res = await GET();
    const body = await res.json();
    expect(body.ai).toBeDefined();
    expect(typeof body.ai.configured).toBe("boolean");
  });
});
