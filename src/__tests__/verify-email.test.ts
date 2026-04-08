import { describe, it, expect, vi, beforeEach } from "vitest";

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

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

const findFirstMock = vi.fn();
const updateMock = vi.fn();
vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findFirst: (...args: unknown[]) => findFirstMock(...args),
      update: (...args: unknown[]) => updateMock(...args),
    },
  },
}));

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: () => ({ success: true }),
}));

let POST: typeof import("@/app/api/auth/verify-email/route").POST;

beforeEach(async () => {
  vi.clearAllMocks();
  const mod = await import("@/app/api/auth/verify-email/route");
  POST = mod.POST;
});

function makeReq(body: unknown): Request {
  return new Request("http://localhost/api/auth/verify-email", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "1.2.3.4" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/verify-email", () => {
  it("rejects requests with no token", async () => {
    const res = await POST(makeReq({}));
    expect(res.status).toBe(400);
  });

  it("rejects when no user has the token", async () => {
    findFirstMock.mockResolvedValueOnce(null);
    const res = await POST(makeReq({ token: "missing-token" }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/invalid|expired/i);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("rejects when the token is expired", async () => {
    findFirstMock.mockResolvedValueOnce({
      id: "u1",
      preferences: {
        emailVerificationToken: "abc",
        emailVerificationExpires: new Date(Date.now() - 1000).toISOString(),
      },
    });
    const res = await POST(makeReq({ token: "abc" }));
    expect(res.status).toBe(400);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("verifies a valid token, sets emailVerifiedAt, and clears the token", async () => {
    findFirstMock.mockResolvedValueOnce({
      id: "u1",
      preferences: {
        emailVerificationToken: "abc",
        emailVerificationExpires: new Date(Date.now() + 60_000).toISOString(),
        awaitingApproval: true,
      },
    });
    updateMock.mockResolvedValueOnce({});

    const res = await POST(makeReq({ token: "abc" }));
    expect(res.status).toBe(200);

    expect(updateMock).toHaveBeenCalledOnce();
    const updatedPrefs = updateMock.mock.calls[0][0].data.preferences;
    expect(updatedPrefs.emailVerifiedAt).toBeDefined();
    expect(updatedPrefs.emailVerificationToken).toBeUndefined();
    expect(updatedPrefs.emailVerificationExpires).toBeUndefined();
    // Preserves unrelated preference fields
    expect(updatedPrefs.awaitingApproval).toBe(true);
  });
});
