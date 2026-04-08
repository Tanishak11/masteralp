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

const mockAuth = vi.fn();
vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

let requireAuth: typeof import("@/lib/api-utils").requireAuth;
let isErrorResponse: typeof import("@/lib/api-utils").isErrorResponse;

beforeAll(async () => {
  const mod = await import("@/lib/api-utils");
  requireAuth = mod.requireAuth;
  isErrorResponse = mod.isErrorResponse;
});

describe("Auth flow integration", () => {
  it("returns 401 when no session exists", async () => {
    mockAuth.mockResolvedValue(null);
    const result = await requireAuth();
    expect(isErrorResponse(result)).toBe(true);
    if (isErrorResponse(result)) {
      expect(result.status).toBe(401);
    }
  });

  it("returns 401 when session has no user", async () => {
    mockAuth.mockResolvedValue({ user: null });
    const result = await requireAuth();
    expect(isErrorResponse(result)).toBe(true);
  });

  it("allows any authenticated user when no roles specified", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "user-1", role: "STUDENT" },
    });
    const result = await requireAuth();
    expect(isErrorResponse(result)).toBe(false);
    if (!isErrorResponse(result)) {
      expect(result.userId).toBe("user-1");
      expect(result.session.user?.role).toBe("STUDENT");
    }
  });

  it("allows users with matching role", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "prof-1", role: "PROFESSOR" },
    });
    const result = await requireAuth("PROFESSOR");
    expect(isErrorResponse(result)).toBe(false);
    if (!isErrorResponse(result)) {
      expect(result.userId).toBe("prof-1");
    }
  });

  it("rejects users with non-matching role", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "student-1", role: "STUDENT" },
    });
    const result = await requireAuth("PROFESSOR");
    expect(isErrorResponse(result)).toBe(true);
    if (isErrorResponse(result)) {
      expect(result.status).toBe(403);
    }
  });

  it("allows admin access with UNIVERSITY_ADMIN role", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "admin-1", role: "UNIVERSITY_ADMIN" },
    });
    const result = await requireAuth("UNIVERSITY_ADMIN");
    expect(isErrorResponse(result)).toBe(false);
  });

  it("supports multiple allowed roles", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "ta-1", role: "PROFESSOR" },
    });
    const result = await requireAuth("PROFESSOR", "UNIVERSITY_ADMIN");
    expect(isErrorResponse(result)).toBe(false);
  });
});
