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

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mockAuth = vi.fn();
vi.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));

vi.mock("@/lib/db", () => ({
  db: { user: { findUnique: vi.fn(), update: vi.fn() } },
}));

const mockCreateCustomer = vi.fn();
const mockCreateSession = vi.fn();
vi.mock("@/lib/stripe", () => ({
  stripe: {
    customers: { create: (...a: unknown[]) => mockCreateCustomer(...a) },
    checkout: { sessions: { create: (...a: unknown[]) => mockCreateSession(...a) } },
  },
  priceIdForRole: (role: string) =>
    role === "STUDENT" ? "price_student_x" : "price_prof_x",
}));

let POST: typeof import("@/app/api/stripe/checkout/route").POST;

beforeAll(async () => {
  const mod = await import("@/app/api/stripe/checkout/route");
  POST = mod.POST;
});

function req(): Request {
  return new Request("http://localhost/api/stripe/checkout", {
    method: "POST",
    headers: { origin: "http://localhost:3000" },
  });
}

const baseUser = {
  id: "u1",
  email: "s@example.com",
  name: "Student",
  role: "STUDENT" as const,
  paymentStatus: "UNPAID" as const,
  stripeCustomerId: null as string | null,
};

describe("POST /api/stripe/checkout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "u1", role: "STUDENT", name: "S", email: "s@example.com" } });
  });

  it("creates a Stripe customer on first checkout and returns the session URL", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue(baseUser as never);
    vi.mocked(db.user.update).mockResolvedValue(baseUser as never);
    mockCreateCustomer.mockResolvedValue({ id: "cus_new" });
    mockCreateSession.mockResolvedValue({ id: "cs_1", url: "https://checkout.stripe.com/xyz" });

    const res = await POST(req());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.url).toBe("https://checkout.stripe.com/xyz");

    // Customer was created with the user's email and metadata
    expect(mockCreateCustomer).toHaveBeenCalledWith(
      expect.objectContaining({ email: "s@example.com", metadata: { userId: "u1" } }),
    );
    // stripeCustomerId was persisted
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { stripeCustomerId: "cus_new" } }),
    );
    // Session uses student price
    expect(mockCreateSession).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "subscription",
        customer: "cus_new",
        line_items: [{ price: "price_student_x", quantity: 1 }],
        allow_promotion_codes: true,
        metadata: { userId: "u1" },
      }),
    );
  });

  it("reuses an existing Stripe customer", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({
      ...baseUser,
      stripeCustomerId: "cus_existing",
    } as never);
    mockCreateSession.mockResolvedValue({ id: "cs_2", url: "https://checkout.stripe.com/abc" });

    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(mockCreateCustomer).not.toHaveBeenCalled();
    expect(mockCreateSession).toHaveBeenCalledWith(
      expect.objectContaining({ customer: "cus_existing" }),
    );
  });

  it("uses the professor price for a PROFESSOR user", async () => {
    const { db } = await import("@/lib/db");
    mockAuth.mockResolvedValue({ user: { id: "u1", role: "PROFESSOR", name: "P", email: "p@example.com" } });
    vi.mocked(db.user.findUnique).mockResolvedValue({
      ...baseUser,
      role: "PROFESSOR",
      stripeCustomerId: "cus_prof",
    } as never);
    mockCreateSession.mockResolvedValue({ id: "cs_3", url: "https://checkout.stripe.com/prof" });

    await POST(req());
    expect(mockCreateSession).toHaveBeenCalledWith(
      expect.objectContaining({ line_items: [{ price: "price_prof_x", quantity: 1 }] }),
    );
  });

  it("rejects already-paid users", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({ ...baseUser, paymentStatus: "PAID" } as never);
    const res = await POST(req());
    expect(res.status).toBe(409);
  });

  it("rejects EXEMPT users", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({ ...baseUser, paymentStatus: "EXEMPT" } as never);
    const res = await POST(req());
    expect(res.status).toBe(409);
  });

  it("rejects admin role", async () => {
    const { db } = await import("@/lib/db");
    mockAuth.mockResolvedValue({ user: { id: "u1", role: "UNIVERSITY_ADMIN", name: "A", email: "a@x.com" } });
    vi.mocked(db.user.findUnique).mockResolvedValue({ ...baseUser, role: "UNIVERSITY_ADMIN" } as never);
    const res = await POST(req());
    expect(res.status).toBe(400);
  });

  it("returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await POST(req());
    expect(res.status).toBe(401);
  });
});
