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
    course: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    enrollment: { findFirst: vi.fn() },
  },
}));

let GET: typeof import("@/app/api/courses/[courseId]/route").GET;
let PATCH: typeof import("@/app/api/courses/[courseId]/route").PATCH;

beforeAll(async () => {
  const mod = await import("@/app/api/courses/[courseId]/route");
  GET = mod.GET;
  PATCH = mod.PATCH;
});

const params = Promise.resolve({ courseId: "course-1" });

const courseData = {
  id: "course-1",
  title: "Accounting 101",
  code: "ACCT101",
  term: "Spring 2026",
  professor: { name: "Dr. Chen", email: "prof@demo.edu" },
  _count: { enrollments: 5, assessments: 2, topics: 4, concepts: 8 },
};

describe("GET /api/courses/[courseId]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);
    const req = new Request("http://localhost/api/courses/course-1");
    const res = await GET(req, { params });
    expect(res.status).toBe(401);
  });

  it("returns course for the owning professor", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue({ id: "course-1" } as never);
    vi.mocked(db.course.findUnique).mockResolvedValue(courseData as never);

    const req = new Request("http://localhost/api/courses/course-1");
    const res = await GET(req, { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.course.title).toBe("Accounting 101");
  });

  it("returns course for an enrolled student", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue(null);
    vi.mocked(db.enrollment.findFirst).mockResolvedValue({ id: "e1" } as never);
    vi.mocked(db.course.findUnique).mockResolvedValue(courseData as never);

    const req = new Request("http://localhost/api/courses/course-1");
    const res = await GET(req, { params });
    expect(res.status).toBe(200);
  });

  it("returns 404 when user has no access", async () => {
    mockAuth.mockResolvedValue({ user: { id: "other", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue(null);
    vi.mocked(db.enrollment.findFirst).mockResolvedValue(null);

    const req = new Request("http://localhost/api/courses/course-1");
    const res = await GET(req, { params });
    expect(res.status).toBe(404);
  });
});

describe("PATCH /api/courses/[courseId]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);
    const req = new Request("http://localhost/api/courses/course-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Updated" }),
    });
    const res = await PATCH(req, { params });
    expect(res.status).toBe(401);
  });

  it("returns 404 when non-owner tries to update", async () => {
    mockAuth.mockResolvedValue({ user: { id: "other", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue(null);

    const req = new Request("http://localhost/api/courses/course-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Updated" }),
    });
    const res = await PATCH(req, { params });
    expect(res.status).toBe(404);
  });

  it("updates course fields for the owner", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue({ id: "course-1" } as never);
    vi.mocked(db.course.update).mockResolvedValue({
      id: "course-1", title: "Updated Title", code: "ACCT101", term: "Spring 2026",
    } as never);

    const req = new Request("http://localhost/api/courses/course-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Updated Title" }),
    });
    const res = await PATCH(req, { params });
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.course.title).toBe("Updated Title");
  });

  it("generates a join code when requested", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue({ id: "course-1" } as never);
    vi.mocked(db.course.update).mockResolvedValue({ id: "course-1", joinCode: "XYZ789" } as never);

    const req = new Request("http://localhost/api/courses/course-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ generateJoinCode: true }),
    });
    const res = await PATCH(req, { params });
    expect(res.status).toBe(200);

    expect(db.course.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          joinCode: expect.any(String),
        }),
      })
    );
  });
});
