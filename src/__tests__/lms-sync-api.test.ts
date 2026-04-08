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

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: vi.fn() },
    course: { findFirst: vi.fn() },
    assessment: { findUnique: vi.fn() },
    integration: { findFirst: vi.fn(), update: vi.fn() },
    enrollment: { findUnique: vi.fn(), create: vi.fn() },
    syncJob: { create: vi.fn(), update: vi.fn() },
  },
}));

vi.mock("@/lib/services/lms", () => ({
  syncRoster: vi.fn(),
  pushGrades: vi.fn(),
  fetchCanvasCourses: vi.fn(),
  ensureValidToken: vi.fn(),
}));

let POST: typeof import("@/app/api/integrations/lms/sync/route").POST;

beforeAll(async () => {
  const mod = await import("@/app/api/integrations/lms/sync/route");
  POST = mod.POST;
});

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/integrations/lms/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/integrations/lms/sync", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 401 for unauthenticated users", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await POST(makeRequest({ action: "courses" }));
    expect(res.status).toBe(401);
  });

  it("returns 403 for students", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const res = await POST(makeRequest({ action: "courses" }));
    expect(res.status).toBe(403);
  });

  it("returns 422 for invalid action", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({
      universityId: "uni-1",
    } as never);

    const res = await POST(makeRequest({ action: "invalid" }));
    expect(res.status).toBe(422);
  });

  it("returns 404 when no Canvas connection exists", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({ universityId: "uni-1" } as never);
    vi.mocked(db.integration.findFirst).mockResolvedValue(null);

    const res = await POST(makeRequest({ action: "courses" }));
    expect(res.status).toBe(404);
  });

  it("fetches Canvas courses when connected", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({ universityId: "uni-1" } as never);
    vi.mocked(db.integration.findFirst).mockResolvedValue({
      id: "int-1", status: "CONNECTED", config: { canvasUrl: "https://canvas.test" },
    } as never);

    const { ensureValidToken, fetchCanvasCourses } = await import("@/lib/services/lms");
    vi.mocked(ensureValidToken).mockResolvedValue({} as never);
    vi.mocked(fetchCanvasCourses).mockResolvedValue([
      { id: 101, name: "ACCT 101", course_code: "ACCT101", enrollment_term_id: 1, workflow_state: "available", total_students: 30 },
    ] as never);

    const res = await POST(makeRequest({ action: "courses" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.courses).toHaveLength(1);
    expect(body.courses[0].name).toBe("ACCT 101");
  });

  it("maps a Canvas course to the integration", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({ universityId: "uni-1" } as never);
    vi.mocked(db.integration.findFirst).mockResolvedValue({
      id: "int-1", status: "CONNECTED", config: { canvasUrl: "https://canvas.test" },
    } as never);
    vi.mocked(db.integration.update).mockResolvedValue({} as never);

    const { ensureValidToken } = await import("@/lib/services/lms");
    vi.mocked(ensureValidToken).mockResolvedValue({} as never);

    const res = await POST(makeRequest({ action: "map_course", canvasCourseId: "101" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.mapped).toBe(true);
  });

  it("triggers roster sync for a valid course", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({ universityId: "uni-1" } as never);
    vi.mocked(db.integration.findFirst).mockResolvedValue({
      id: "int-1", status: "CONNECTED", config: { canvasUrl: "https://canvas.test" },
    } as never);
    vi.mocked(db.course.findFirst).mockResolvedValue({ id: "course-1" } as never);

    const { ensureValidToken, syncRoster } = await import("@/lib/services/lms");
    vi.mocked(ensureValidToken).mockResolvedValue({} as never);
    vi.mocked(syncRoster).mockResolvedValue({
      matched: 10, created: 5, skipped: 2, errors: [],
    });

    const res = await POST(makeRequest({ action: "roster", courseId: "course-1" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.matched).toBe(10);
    expect(body.created).toBe(5);
  });

  it("returns 422 when courseId missing for roster sync", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({ universityId: "uni-1" } as never);
    vi.mocked(db.integration.findFirst).mockResolvedValue({
      id: "int-1", status: "CONNECTED", config: {},
    } as never);

    const { ensureValidToken } = await import("@/lib/services/lms");
    vi.mocked(ensureValidToken).mockResolvedValue({} as never);

    const res = await POST(makeRequest({ action: "roster" }));
    expect(res.status).toBe(422);
  });
});
