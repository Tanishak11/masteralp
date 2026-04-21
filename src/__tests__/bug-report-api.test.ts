import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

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

const mockRateLimit = vi.fn();
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: (...args: unknown[]) => mockRateLimit(...args),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const mockAuth = vi.fn();
vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    bugReport: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

let POST: typeof import("@/app/api/bugs/route").POST;
let GET: typeof import("@/app/api/bugs/route").GET;

beforeAll(async () => {
  const mod = await import("@/app/api/bugs/route");
  POST = mod.POST;
  GET = mod.GET;
});

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/bugs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const authedStudent = {
  user: { id: "user-1", role: "STUDENT", name: "S", email: "s@x.edu" },
};

const validBody = {
  title: "Quiz crash",
  description: "When I click submit, the page blows up.",
  pageUrl: "https://masteralp.example/student/assessments/abc",
  userAgent: "Mozilla/5.0",
  route: "/student/assessments/[id]",
};

describe("POST /api/bugs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRateLimit.mockReturnValue({ success: true, remaining: 9, resetAt: Date.now() + 3600_000 });
    mockAuth.mockResolvedValue(authedStudent);
    delete process.env.BUG_AUTO_TRIAGE;
  });

  it("creates a bug report for an authed user and returns 201", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.bugReport.create).mockResolvedValue({ id: "bug-1" } as never);

    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBe("bug-1");
    expect(db.bugReport.create).toHaveBeenCalledOnce();
    const args = vi.mocked(db.bugReport.create).mock.calls[0][0];
    expect(args.data.reporterId).toBe("user-1");
    expect(args.data.reporterRole).toBe("STUDENT");
    expect(args.data.title).toBe("Quiz crash");
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(401);
  });

  it("returns 422 for title that is too short", async () => {
    const res = await POST(makeRequest({ ...validBody, title: "hi" }));
    expect(res.status).toBe(422);
  });

  it("returns 422 for description that is too short", async () => {
    const res = await POST(makeRequest({ ...validBody, description: "short" }));
    expect(res.status).toBe(422);
  });

  it("returns 429 when rate-limited", async () => {
    mockRateLimit.mockReturnValue({ success: false, remaining: 0, resetAt: Date.now() + 3600_000 });
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(429);
  });

  it("returns 400 for invalid JSON body", async () => {
    const badReq = new Request("http://localhost/api/bugs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "not json",
    });
    const res = await POST(badReq);
    expect(res.status).toBe(400);
  });
});

describe("GET /api/bugs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(authedStudent);
  });

  it("returns the caller's own bugs", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.bugReport.findMany).mockResolvedValue([
      { id: "b1", title: "A", status: "OPEN", priority: null, category: null, createdAt: new Date(), prUrl: null },
    ] as never);

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.bugs).toHaveLength(1);
    const findManyArgs = vi.mocked(db.bugReport.findMany).mock.calls[0][0];
    expect(findManyArgs.where.reporterId).toBe("user-1");
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
  });
});
