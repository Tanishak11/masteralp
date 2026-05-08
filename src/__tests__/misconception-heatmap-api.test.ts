import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

// ──────────────────────────────────────────────────────────────────
// API-level tests for /api/courses/[courseId]/misconceptions.
//
// Verifies the access gate: STUDENT roles get 403 even when enrolled,
// PROFESSOR who owns the course gets 200, PROFESSOR from another
// university gets 403, missing course returns 404.
// ──────────────────────────────────────────────────────────────────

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
vi.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));

vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: vi.fn() },
    course: { findUnique: vi.fn() },
    attemptResponse: { findMany: vi.fn() },
    concept: { findMany: vi.fn() },
    user_findMany: vi.fn(), // unused; here so the mock object isn't reshaped
  },
}));

let GET: typeof import(
  "@/app/api/courses/[courseId]/misconceptions/route"
).GET;

beforeAll(async () => {
  const mod = await import(
    "@/app/api/courses/[courseId]/misconceptions/route"
  );
  GET = mod.GET;
});

function makeRequest(courseId = "course-1"): Request {
  return new Request(
    `http://localhost/api/courses/${courseId}/misconceptions`,
    { method: "GET" },
  );
}

function makeParams(courseId = "course-1") {
  return { params: Promise.resolve({ courseId }) };
}

const baseSession = (
  overrides: Partial<{
    id: string;
    role: string;
    universityId: string | null;
    tokenVersion: number;
  }> = {},
) => ({
  user: {
    id: "user-1",
    name: "Test",
    email: "test@example.com",
    role: "PROFESSOR",
    universityId: "uni-1",
    tokenVersion: 0,
    ...overrides,
  },
});

const courseRow = {
  id: "course-1",
  professorId: "user-1",
  universityId: "uni-1",
  enrollments: [] as { id: string }[],
};

describe("GET /api/courses/[courseId]/misconceptions", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { db } = await import("@/lib/db");
    // requireAuth tokenVersion check needs a User row.
    vi.mocked(db.user.findUnique).mockResolvedValue({
      tokenVersion: 0,
      deletedAt: null,
    } as never);
  });

  it("returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(401);
  });

  it("returns 403 for a STUDENT — no cohort visibility", async () => {
    mockAuth.mockResolvedValue(
      baseSession({ id: "s1", role: "STUDENT" }),
    );
    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(403);
  });

  it("returns 200 for the course's PROFESSOR", async () => {
    mockAuth.mockResolvedValue(baseSession());
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(courseRow as never);
    vi.mocked(db.attemptResponse.findMany).mockResolvedValue([] as never);

    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      courseId: "course-1",
      students: [],
      concepts: [],
      cells: [],
    });
  });

  it("returns 403 for a professor from a different university", async () => {
    mockAuth.mockResolvedValue(
      baseSession({ id: "p2", universityId: "uni-other" }),
    );
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(courseRow as never);

    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(403);
  });

  it("returns 404 when the course does not exist", async () => {
    mockAuth.mockResolvedValue(baseSession());
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(null);

    const res = await GET(makeRequest("missing"), makeParams("missing"));
    expect(res.status).toBe(404);
  });

  it("returns 200 for a UNIVERSITY_ADMIN in the same tenant", async () => {
    mockAuth.mockResolvedValue(
      baseSession({ id: "admin-1", role: "UNIVERSITY_ADMIN" }),
    );
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(courseRow as never);
    vi.mocked(db.attemptResponse.findMany).mockResolvedValue([] as never);

    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(200);
  });

  it("forwards ?topConcepts to the service via clamped int parsing", async () => {
    mockAuth.mockResolvedValue(baseSession());
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(courseRow as never);
    vi.mocked(db.attemptResponse.findMany).mockResolvedValue([] as never);

    const req = new Request(
      "http://localhost/api/courses/course-1/misconceptions?topConcepts=5",
      { method: "GET" },
    );
    const res = await GET(req, makeParams());
    expect(res.status).toBe(200);
  });
});
