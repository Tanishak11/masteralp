import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

// Avoid pulling pdf parsers / pubsub when importing route handlers.
vi.mock("@/lib/services/materials", () => ({
  isAllowedMimeType: () => true,
  isAllowedFileSize: () => true,
  processMaterial: vi.fn(),
}));
vi.mock("@/lib/storage", () => ({
  getStorage: () => ({
    save: vi.fn(),
    delete: vi.fn(),
    getSignedUrl: vi.fn().mockResolvedValue("http://signed.example/file"),
  }),
}));
vi.mock("@/lib/services/event-bus", () => ({}));
vi.mock("@google-cloud/pubsub", () => ({}));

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
    course: { findUnique: vi.fn(), findFirst: vi.fn() },
    enrollment: { findUnique: vi.fn(), findMany: vi.fn() },
    assignment: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    assignmentGroup: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
    assignmentGroupMember: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
    },
    assignmentSubmission: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

let listGET: typeof import("@/app/api/professor/courses/[courseId]/assignments/route").GET;
let listPOST: typeof import("@/app/api/professor/courses/[courseId]/assignments/route").POST;
let studentListGET: typeof import("@/app/api/student/courses/[courseId]/assignments/route").GET;
let studentDetailGET: typeof import("@/app/api/student/courses/[courseId]/assignments/[assignmentId]/route").GET;

beforeAll(async () => {
  const m1 = await import("@/app/api/professor/courses/[courseId]/assignments/route");
  listGET = m1.GET;
  listPOST = m1.POST;
  const m2 = await import("@/app/api/student/courses/[courseId]/assignments/route");
  studentListGET = m2.GET;
  const m3 = await import(
    "@/app/api/student/courses/[courseId]/assignments/[assignmentId]/route"
  );
  studentDetailGET = m3.GET;
});

beforeEach(() => vi.clearAllMocks());

const courseParams = Promise.resolve({ courseId: "c1" });

describe("Professor: list/create assignments", () => {
  it("rejects non-professors with 403", async () => {
    mockAuth.mockResolvedValue({ user: { id: "u1", role: "STUDENT" } });
    const req = new Request("http://localhost/api/professor/courses/c1/assignments");
    const res = await listGET(req, { params: courseParams });
    expect(res.status).toBe(403);
  });

  it("returns assignments for course owner", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue({
      id: "c1",
      professorId: "prof",
    } as never);
    vi.mocked(db.assignment.findMany).mockResolvedValue([] as never);
    const req = new Request("http://localhost/api/professor/courses/c1/assignments");
    const res = await listGET(req, { params: courseParams });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.assignments).toEqual([]);
  });

  it("rejects when professor doesn't own the course", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof2", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue({
      id: "c1",
      professorId: "different-prof",
    } as never);
    const req = new Request("http://localhost/api/professor/courses/c1/assignments");
    const res = await listGET(req, { params: courseParams });
    expect(res.status).toBe(403);
  });

  it("creates an assignment with default GROUP mode", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue({
      id: "c1",
      professorId: "prof",
    } as never);
    vi.mocked(db.assignment.create).mockResolvedValue({
      id: "a1",
      title: "Hackathon",
      mode: "GROUP",
    } as never);

    const req = new Request("http://localhost/api/professor/courses/c1/assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Hackathon" }),
    });
    const res = await listPOST(req, { params: courseParams });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.assignment.id).toBe("a1");
    expect(vi.mocked(db.assignment.create)).toHaveBeenCalled();
  });

  it("rejects invalid title", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof", role: "PROFESSOR" } });
    const req = new Request("http://localhost/api/professor/courses/c1/assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "" }),
    });
    const res = await listPOST(req, { params: courseParams });
    expect(res.status).toBe(422);
  });
});

describe("Student: list/detail assignments", () => {
  it("only returns PUBLISHED assignments to enrolled students", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.enrollment.findUnique).mockResolvedValue({
      id: "e1",
      status: "APPROVED",
    } as never);
    vi.mocked(db.assignment.findMany).mockResolvedValue([
      {
        id: "a1",
        title: "Pub",
        status: "PUBLISHED",
        mode: "GROUP",
        groupCreationMode: "PROFESSOR_CREATED",
        dueAt: null,
        submissionsLocked: false,
        chatEnabled: true,
        instructionsText: "do it",
        instructionsMaterial: null,
        _count: { submissions: 0, groups: 0 },
      },
    ] as never);
    const req = new Request("http://localhost/api/student/courses/c1/assignments");
    const res = await studentListGET(req, { params: courseParams });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.assignments).toHaveLength(1);
    // Verify the where clause includes status PUBLISHED
    const findManyArg = vi.mocked(db.assignment.findMany).mock.calls[0]?.[0];
    expect(findManyArg?.where).toMatchObject({
      courseId: "c1",
      status: "PUBLISHED",
    });
  });

  it("rejects unenrolled student with 403", async () => {
    mockAuth.mockResolvedValue({ user: { id: "outsider", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.enrollment.findUnique).mockResolvedValue(null);
    const req = new Request("http://localhost/api/student/courses/c1/assignments");
    const res = await studentListGET(req, { params: courseParams });
    expect(res.status).toBe(403);
  });

  it("404s when an assignment is DRAFT for a student", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.assignment.findUnique).mockResolvedValue({
      id: "a1",
      courseId: "c1",
      status: "DRAFT",
      title: "X",
      instructionsText: "",
      mode: "GROUP",
      groupCreationMode: "PROFESSOR_CREATED",
      maxGroupSize: 6,
      submissionsLocked: false,
      chatEnabled: true,
      instructionMaterialVisibleToStudents: false,
      dueAt: null,
      instructionsMaterial: null,
    } as never);
    vi.mocked(db.enrollment.findUnique).mockResolvedValue({
      id: "e1",
      status: "APPROVED",
    } as never);
    const params = Promise.resolve({ courseId: "c1", assignmentId: "a1" });
    const req = new Request(
      "http://localhost/api/student/courses/c1/assignments/a1"
    );
    const res = await studentDetailGET(req, { params });
    expect(res.status).toBe(404);
  });
});
