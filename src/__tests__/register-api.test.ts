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

const mockRateLimit = vi.fn();
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: (...args: unknown[]) => mockRateLimit(...args),
}));

vi.mock("bcryptjs", () => ({
  hash: vi.fn().mockResolvedValue("hashed-password"),
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: vi.fn(), create: vi.fn() },
    university: { findFirst: vi.fn(), create: vi.fn() },
  },
}));

// Stub the email provider so the register route doesn't pull in @sendgrid/mail / resend
vi.mock("@/lib/email/provider", () => ({
  getEmailProvider: () => ({ send: vi.fn().mockResolvedValue({ success: true }) }),
}));

let POST: typeof import("@/app/api/auth/register/route").POST;

beforeAll(async () => {
  const mod = await import("@/app/api/auth/register/route");
  POST = mod.POST;
});

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// Password meets the 2026-05 audit P2-2 schema: ≥12 chars, upper,
// lower, digit, symbol.
const validStudent = {
  name: "Test Student",
  email: "student@demo.edu",
  password: "Test-Pass-123!",
  role: "STUDENT" as const,
};

describe("POST /api/auth/register", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockRateLimit.mockReturnValue({ success: true, remaining: 4, resetAt: Date.now() + 60000 });
  });

  it("registers a new student and returns 201", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue(null);
    vi.mocked(db.university.findFirst).mockResolvedValue({
      id: "uni-1", name: "Demo University", slug: "demo-university", domain: "demo.edu",
      createdAt: new Date(), updatedAt: new Date(), settings: null, ssoEnabled: false,
    });
    vi.mocked(db.user.create).mockResolvedValue({
      id: "user-1", name: "Test Student", email: "student@demo.edu", role: "STUDENT",
      passwordHash: "hashed", universityId: "uni-1", avatarUrl: null, onboardedAt: null,
      preferences: null, createdAt: new Date(), updatedAt: new Date(),
    });

    const res = await POST(makeRequest(validStudent));
    expect(res.status).toBe(201);

    const body = await res.json();
    expect(body.user.email).toBe("student@demo.edu");
    expect(body.user.role).toBe("STUDENT");
    expect(body.user.id).toBe("user-1");
  });

  it("registers a professor and returns 201", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue(null);
    vi.mocked(db.university.findFirst).mockResolvedValue({
      id: "uni-1", name: "Demo University", slug: "demo-university", domain: "demo.edu",
      createdAt: new Date(), updatedAt: new Date(), settings: null, ssoEnabled: false,
    });
    vi.mocked(db.user.create).mockResolvedValue({
      id: "prof-1", name: "Dr. Smith", email: "prof@demo.edu", role: "PROFESSOR",
      passwordHash: "hashed", universityId: "uni-1", avatarUrl: null, onboardedAt: null,
      preferences: null, createdAt: new Date(), updatedAt: new Date(),
    });

    const res = await POST(makeRequest({
      name: "Dr. Smith", email: "prof@demo.edu", password: "Test-Pass-123!", role: "PROFESSOR",
    }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.user.role).toBe("PROFESSOR");
  });

  it("returns 400 for invalid input (short name)", async () => {
    const res = await POST(makeRequest({ ...validStudent, name: "A" }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("Invalid input");
  });

  it("returns 400 for invalid input (bad email)", async () => {
    const res = await POST(makeRequest({ ...validStudent, email: "not-an-email" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 for invalid input (short password)", async () => {
    const res = await POST(makeRequest({ ...validStudent, password: "short" }));
    expect(res.status).toBe(400);
  });

  it("returns 409 when email already exists", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({ id: "existing-user" } as never);

    const res = await POST(makeRequest(validStudent));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("Email already registered");
  });

  it("returns 429 when rate limited", async () => {
    mockRateLimit.mockReturnValue({ success: false, remaining: 0, resetAt: Date.now() + 60000 });

    const res = await POST(makeRequest(validStudent));
    expect(res.status).toBe(429);
  });

  it("accepts any email domain (open registration)", async () => {
    // The university-domain allowlist was removed in favour of open
    // registration. Any valid email should be accepted.
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue(null);
    vi.mocked(db.university.findFirst).mockResolvedValue({
      id: "uni-1", name: "Demo University", slug: "demo-university", domain: "demo.edu",
      createdAt: new Date(), updatedAt: new Date(), settings: null, ssoEnabled: false,
    });
    vi.mocked(db.user.create).mockResolvedValue({
      id: "user-other",
      name: "Other Student",
      email: "student@other.edu",
      role: "STUDENT",
      passwordHash: "hashed",
      universityId: "uni-1",
      avatarUrl: null,
      onboardedAt: null,
      preferences: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await POST(makeRequest({
      ...validStudent, email: "student@other.edu",
    }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.user.email).toBe("student@other.edu");
  });

  it("bootstraps a university when none exists", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue(null);
    vi.mocked(db.university.findFirst).mockResolvedValue(null);
    vi.mocked(db.university.create).mockResolvedValue({
      id: "new-uni", name: "Demo University", slug: "demo-university", domain: "demo.edu",
      createdAt: new Date(), updatedAt: new Date(), settings: null, ssoEnabled: false,
    });
    vi.mocked(db.user.create).mockResolvedValue({
      id: "user-1", name: "Test Student", email: "student@demo.edu", role: "STUDENT",
      passwordHash: "hashed", universityId: "new-uni", avatarUrl: null, onboardedAt: null,
      preferences: null, createdAt: new Date(), updatedAt: new Date(),
    });

    const res = await POST(makeRequest(validStudent));
    expect(res.status).toBe(201);
    expect(db.university.create).toHaveBeenCalledOnce();
  });
});
