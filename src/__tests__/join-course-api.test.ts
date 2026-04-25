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

const mockAuth = vi.fn();
vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    course: { findFirst: vi.fn() },
    enrollment: { findUnique: vi.fn(), create: vi.fn() },
    courseRosterEntry: { count: vi.fn(), findUnique: vi.fn() },
    user: { update: vi.fn() },
    // $transaction in the route just runs an array of promises sequentially.
    // We approximate by resolving each entry — same control flow.
    $transaction: vi.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  },
}));

let POST: typeof import("@/app/api/courses/join/route").POST;

beforeAll(async () => {
  const mod = await import("@/app/api/courses/join/route");
  POST = mod.POST;
});

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/courses/join", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/courses/join", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    // Default to the ungated (no roster) path so existing tests keep working.
    const { db } = await import("@/lib/db");
    vi.mocked(db.courseRosterEntry.count).mockResolvedValue(0);
  });

  it("returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await POST(makeRequest({ code: "ABC123" }));
    expect(res.status).toBe(401);
  });

  it("returns 403 for non-student role", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const res = await POST(makeRequest({ code: "ABC123" }));
    expect(res.status).toBe(403);
  });

  it("returns 422 for code that is too short", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const res = await POST(makeRequest({ code: "AB" }));
    expect(res.status).toBe(422);
  });

  it("returns 404 when course not found", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue(null);

    const res = await POST(makeRequest({ code: "INVALID" }));
    expect(res.status).toBe(404);
  });

  it("returns 404 when course is inactive", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue({
      id: "c1", title: "Accounting", code: "ACCT101", isActive: false,
    } as never);

    const res = await POST(makeRequest({ code: "ABC123" }));
    expect(res.status).toBe(404);
  });

  it("returns 409 when already enrolled", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue({
      id: "c1", title: "Accounting", code: "ACCT101", isActive: true,
    } as never);
    vi.mocked(db.enrollment.findUnique).mockResolvedValue({ id: "e1", status: "APPROVED" } as never);

    const res = await POST(makeRequest({ code: "ABC123" }));
    expect(res.status).toBe(409);
    const body = await res.json();
    // Route returns a stable machine-readable enum, not a human sentence.
    expect(body.error).toBe("ALREADY_ENROLLED");
  });

  it("enrolls student and returns success (ungated course)", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue({
      id: "c1", title: "Accounting", code: "ACCT101", isActive: true,
    } as never);
    vi.mocked(db.enrollment.findUnique).mockResolvedValue(null);
    vi.mocked(db.courseRosterEntry.count).mockResolvedValue(0);
    vi.mocked(db.enrollment.create).mockResolvedValue({ id: "e-new" } as never);

    const res = await POST(makeRequest({ code: "ABC123" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.enrolled).toBe(true);
    expect(body.course.id).toBe("c1");
  });

  it("normalizes join code to uppercase", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue({
      id: "c1", title: "Accounting", code: "ACCT101", isActive: true,
    } as never);
    vi.mocked(db.enrollment.findUnique).mockResolvedValue(null);
    vi.mocked(db.courseRosterEntry.count).mockResolvedValue(0);
    vi.mocked(db.enrollment.create).mockResolvedValue({ id: "e-new" } as never);

    await POST(makeRequest({ code: "abc123" }));

    expect(db.course.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { joinCode: "ABC123" },
      })
    );
  });
});
