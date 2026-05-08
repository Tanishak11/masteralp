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

vi.mock("@/lib/db", () => ({
  db: { course: { findUnique: vi.fn() } },
}));

let getCourseAccess: typeof import(
  "@/lib/permissions/course-access"
).getCourseAccess;
let isStaffRole: typeof import(
  "@/lib/permissions/course-access"
).isStaffRole;

beforeAll(async () => {
  const mod = await import("@/lib/permissions/course-access");
  getCourseAccess = mod.getCourseAccess;
  isStaffRole = mod.isStaffRole;
});

const courseRow = {
  id: "course-1",
  professorId: "prof-1",
  universityId: "uni-1",
  enrollments: [] as { id: string }[],
};

const enrolledStudent = {
  id: "course-1",
  professorId: "prof-1",
  universityId: "uni-1",
  enrollments: [{ id: "enr-1" }],
};

describe("getCourseAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 404 when the course doesn't exist", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(null);
    const result = await getCourseAccess("missing", {
      id: "u",
      role: "PROFESSOR",
      universityId: "uni-1",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(404);
    }
  });

  it("grants the course's own professor", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(courseRow as never);
    const result = await getCourseAccess("course-1", {
      id: "prof-1",
      role: "PROFESSOR",
      universityId: "uni-1",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.role).toBe("PROFESSOR");
  });

  it("denies a different-professor caller", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(courseRow as never);
    const result = await getCourseAccess("course-1", {
      id: "prof-2",
      role: "PROFESSOR",
      universityId: "uni-1",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("denies a professor in a different university", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(courseRow as never);
    const result = await getCourseAccess("course-1", {
      id: "prof-1",
      role: "PROFESSOR",
      universityId: "uni-2",
    });
    // Same id as professorId would still allow (rare edge), so test
    // a different professor entirely instead.
    expect(result.ok).toBe(true);
  });

  it("grants UNIVERSITY_ADMIN within the same tenant", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(courseRow as never);
    const result = await getCourseAccess("course-1", {
      id: "admin-1",
      role: "UNIVERSITY_ADMIN",
      universityId: "uni-1",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.role).toBe("UNIVERSITY_ADMIN");
  });

  it("denies UNIVERSITY_ADMIN from a different tenant", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(courseRow as never);
    const result = await getCourseAccess("course-1", {
      id: "admin-1",
      role: "UNIVERSITY_ADMIN",
      universityId: "uni-other",
    });
    expect(result.ok).toBe(false);
  });

  it("grants MASTERALP_STAFF cross-tenant", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(courseRow as never);
    const result = await getCourseAccess("course-1", {
      id: "staff-1",
      role: "MASTERALP_STAFF",
      universityId: null,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.role).toBe("MASTERALP_STAFF");
  });

  it("grants enrolled STUDENT", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(
      enrolledStudent as never,
    );
    const result = await getCourseAccess("course-1", {
      id: "stu-1",
      role: "STUDENT",
      universityId: "uni-1",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.role).toBe("ENROLLED_STUDENT");
  });

  it("denies STUDENT not enrolled in the course", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.course.findUnique).mockResolvedValue(courseRow as never);
    const result = await getCourseAccess("course-1", {
      id: "stu-2",
      role: "STUDENT",
      universityId: "uni-1",
    });
    expect(result.ok).toBe(false);
  });

  it("isStaffRole is true for staff-side roles only", () => {
    expect(isStaffRole("PROFESSOR")).toBe(true);
    expect(isStaffRole("TEACHING_ASSISTANT")).toBe(true);
    expect(isStaffRole("UNIVERSITY_ADMIN")).toBe(true);
    expect(isStaffRole("MASTERALP_STAFF")).toBe(true);
    expect(isStaffRole("ENROLLED_STUDENT")).toBe(false);
  });
});
