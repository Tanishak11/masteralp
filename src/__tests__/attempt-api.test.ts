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
    assessment: { findUnique: vi.fn() },
    assessmentAttempt: { findFirst: vi.fn(), create: vi.fn() },
  },
}));

let POST: typeof import("@/app/api/attempts/route").POST;

beforeAll(async () => {
  const mod = await import("@/app/api/attempts/route");
  POST = mod.POST;
});

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/attempts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const publishedAssessment = {
  id: "assess-1",
  status: "PUBLISHED",
  totalPoints: 20,
  closesAt: null,
  course: {
    enrollments: [{ studentId: "s1" }, { studentId: "s2" }],
  },
  policy: null,
};

describe("POST /api/attempts", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await POST(makeRequest({ assessmentId: "assess-1" }));
    expect(res.status).toBe(401);
  });

  it("returns 403 for non-student role", async () => {
    mockAuth.mockResolvedValue({ user: { id: "prof-1", role: "PROFESSOR" } });
    const res = await POST(makeRequest({ assessmentId: "assess-1" }));
    expect(res.status).toBe(403);
  });

  it("returns 400 for invalid input", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const res = await POST(makeRequest({}));
    expect(res.status).toBe(400);
  });

  it("returns 404 when assessment not found", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.assessment.findUnique).mockResolvedValue(null);

    const res = await POST(makeRequest({ assessmentId: "nonexistent" }));
    expect(res.status).toBe(404);
  });

  it("returns 403 when assessment has closed", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.assessment.findUnique).mockResolvedValue({
      ...publishedAssessment,
      closesAt: new Date("2020-01-01"),
    } as never);

    const res = await POST(makeRequest({ assessmentId: "assess-1" }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain("closed");
  });

  it("returns 403 when student is not enrolled", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s-unenrolled", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.assessment.findUnique).mockResolvedValue(publishedAssessment as never);

    const res = await POST(makeRequest({ assessmentId: "assess-1" }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain("Not enrolled");
  });

  it("returns existing attempt for duplicate ORIGINAL attempt", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.assessment.findUnique).mockResolvedValue(publishedAssessment as never);
    vi.mocked(db.assessmentAttempt.findFirst).mockResolvedValue({
      id: "existing-attempt", status: "IN_PROGRESS", assessmentId: "assess-1",
    } as never);

    const res = await POST(makeRequest({ assessmentId: "assess-1" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.attempt.id).toBe("existing-attempt");
  });

  it("creates a new attempt for enrolled student", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.assessment.findUnique).mockResolvedValue(publishedAssessment as never);
    vi.mocked(db.assessmentAttempt.findFirst).mockResolvedValue(null);
    vi.mocked(db.assessmentAttempt.create).mockResolvedValue({
      id: "new-attempt", assessmentId: "assess-1", studentId: "s1",
      status: "IN_PROGRESS", attemptType: "ORIGINAL", maxPossible: 20,
    } as never);

    const res = await POST(makeRequest({ assessmentId: "assess-1" }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.attempt.id).toBe("new-attempt");
    expect(body.attempt.maxPossible).toBe(20);
  });

  it("creates a retake attempt with parent reference", async () => {
    mockAuth.mockResolvedValue({ user: { id: "s1", role: "STUDENT" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.assessment.findUnique).mockResolvedValue(publishedAssessment as never);
    // 2026-05 audit P1-8 — the route now verifies the parent attempt
    // belongs to the calling student before chaining a retake.
    vi.mocked(db.assessmentAttempt.findFirst).mockResolvedValue({
      id: "original-attempt",
    } as never);
    vi.mocked(db.assessmentAttempt.create).mockResolvedValue({
      id: "retake-attempt", assessmentId: "assess-1", studentId: "s1",
      status: "IN_PROGRESS", attemptType: "RETAKE", parentAttemptId: "original-attempt",
    } as never);

    const res = await POST(makeRequest({
      assessmentId: "assess-1",
      attemptType: "RETAKE",
      parentAttemptId: "original-attempt",
    }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.attempt.attemptType).toBe("RETAKE");
  });
});
