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
    enrollment: { findFirst: vi.fn() },
    assessment: { findMany: vi.fn(), create: vi.fn() },
  },
}));

let GET: typeof import("@/app/api/courses/[courseId]/assessments/route").GET;
let POST: typeof import("@/app/api/courses/[courseId]/assessments/route").POST;

beforeAll(async () => {
  const mod = await import("@/app/api/courses/[courseId]/assessments/route");
  GET = mod.GET;
  POST = mod.POST;
});

const params = Promise.resolve({ courseId: "course-1" });

describe("GET /api/courses/[courseId]/assessments", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);
    const req = new Request("http://localhost/api/courses/course-1/assessments");
    const res = await GET(req, { params });
    expect(res.status).toBe(401);
  });

  it("returns assessments for course owner", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue({ id: "course-1" } as never);
    vi.mocked(db.assessment.findMany).mockResolvedValue([
      { id: "a1", title: "Midterm", type: "EXAM", status: "PUBLISHED", _count: { questions: 5, attempts: 12 }, policy: null },
      { id: "a2", title: "Quiz 1", type: "QUIZ", status: "DRAFT", _count: { questions: 3, attempts: 0 }, policy: null },
    ] as never);

    const req = new Request("http://localhost/api/courses/course-1/assessments");
    const res = await GET(req, { params });
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.assessments).toHaveLength(2);
    expect(body.assessments[0].title).toBe("Midterm");
  });

  it("returns assessments for enrolled student", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue(null);
    vi.mocked(db.enrollment.findFirst).mockResolvedValue({ id: "e1" } as never);
    vi.mocked(db.assessment.findMany).mockResolvedValue([]);

    const req = new Request("http://localhost/api/courses/course-1/assessments");
    const res = await GET(req, { params });
    expect(res.status).toBe(200);
  });

  it("returns 404 for unauthorized user", async () => {
    mockAuth.mockResolvedValue({ user: { id: "outsider", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue(null);
    vi.mocked(db.enrollment.findFirst).mockResolvedValue(null);

    const req = new Request("http://localhost/api/courses/course-1/assessments");
    const res = await GET(req, { params });
    expect(res.status).toBe(404);
  });
});

describe("POST /api/courses/[courseId]/assessments", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 403 for non-professor", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const req = new Request("http://localhost/api/courses/course-1/assessments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Quiz", type: "QUIZ" }),
    });
    const res = await POST(req, { params });
    expect(res.status).toBe(403);
  });

  it("returns 404 when professor does not own the course", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-2", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue(null);

    const req = new Request("http://localhost/api/courses/course-1/assessments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Quiz", type: "QUIZ" }),
    });
    const res = await POST(req, { params });
    expect(res.status).toBe(404);
  });

  it("creates an assessment with default policy", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue({ id: "course-1" } as never);
    vi.mocked(db.assessment.create).mockResolvedValue({
      id: "a-new", title: "Midterm", type: "EXAM", status: "DRAFT",
      courseId: "course-1", totalPoints: 0, policy: { id: "p1" },
    } as never);

    const req = new Request("http://localhost/api/courses/course-1/assessments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Midterm", type: "EXAM" }),
    });
    const res = await POST(req, { params });
    expect(res.status).toBe(201);

    const body = await res.json();
    expect(body.assessment.title).toBe("Midterm");
    expect(body.assessment.policy).toBeDefined();
  });

  it("returns 400 for missing required fields", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue({ id: "course-1" } as never);

    const req = new Request("http://localhost/api/courses/course-1/assessments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "" }),
    });
    const res = await POST(req, { params });
    expect(res.status).toBe(400);
  });

  it("accepts optional time limit and instructions", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findFirst).mockResolvedValue({ id: "course-1" } as never);
    vi.mocked(db.assessment.create).mockResolvedValue({
      id: "a-new", title: "Timed Quiz", type: "QUIZ", timeLimit: 30,
      instructions: "No notes allowed", policy: { id: "p1" },
    } as never);

    const req = new Request("http://localhost/api/courses/course-1/assessments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Timed Quiz", type: "QUIZ", timeLimit: 30, instructions: "No notes allowed",
      }),
    });
    const res = await POST(req, { params });
    expect(res.status).toBe(201);

    const body = await res.json();
    expect(body.assessment.timeLimit).toBe(30);
  });
});
