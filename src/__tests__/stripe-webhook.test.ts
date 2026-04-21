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

vi.mock("@/lib/db", () => ({
  db: { user: { findUnique: vi.fn(), update: vi.fn() } },
}));

const mockConstructEvent = vi.fn();
vi.mock("@/lib/stripe", () => ({
  stripe: { webhooks: { constructEvent: (...a: unknown[]) => mockConstructEvent(...a) } },
}));

let POST: typeof import("@/app/api/stripe/webhook/route").POST;

beforeAll(async () => {
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
  const mod = await import("@/app/api/stripe/webhook/route");
  POST = mod.POST;
});

function webhookReq(body: string, signature = "sig_good"): Request {
  return new Request("http://localhost/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": signature, "content-type": "application/json" },
    body,
  });
}

describe("POST /api/stripe/webhook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects missing stripe-signature header", async () => {
    const req = new Request("http://localhost/api/stripe/webhook", {
      method: "POST",
      body: "{}",
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("rejects bad signatures", async () => {
    mockConstructEvent.mockImplementation(() => {
      throw new Error("Invalid signature");
    });
    const res = await POST(webhookReq("{}", "sig_bad"));
    expect(res.status).toBe(400);
  });

  it("flips user to PAID on checkout.session.completed", async () => {
    const { db } = await import("@/lib/db");
    mockConstructEvent.mockReturnValue({
      id: "evt_1",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_1",
          customer: "cus_123",
          subscription: "sub_abc",
          metadata: { userId: "u1" },
        },
      },
    });
    vi.mocked(db.user.findUnique).mockResolvedValue({ id: "u1" } as never);

    const res = await POST(webhookReq("{}"));
    expect(res.status).toBe(200);
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "u1" },
        data: expect.objectContaining({
          paymentStatus: "PAID",
          stripeCustomerId: "cus_123",
          stripeSubscriptionId: "sub_abc",
        }),
      }),
    );
  });

  it("flips user to PAID on subscription.updated when status=active", async () => {
    const { db } = await import("@/lib/db");
    mockConstructEvent.mockReturnValue({
      id: "evt_2",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_abc",
          customer: "cus_123",
          status: "active",
          start_date: Math.floor(Date.now() / 1000),
          metadata: { userId: "u1" },
        },
      },
    });
    vi.mocked(db.user.findUnique).mockResolvedValue({ id: "u1" } as never);

    const res = await POST(webhookReq("{}"));
    expect(res.status).toBe(200);
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentStatus: "PAID" }),
      }),
    );
  });

  it("flips user to CANCELLED on subscription.updated when status=canceled", async () => {
    const { db } = await import("@/lib/db");
    mockConstructEvent.mockReturnValue({
      id: "evt_3",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_abc",
          customer: "cus_123",
          status: "canceled",
          metadata: { userId: "u1" },
        },
      },
    });
    vi.mocked(db.user.findUnique).mockResolvedValue({ id: "u1" } as never);

    const res = await POST(webhookReq("{}"));
    expect(res.status).toBe(200);
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentStatus: "CANCELLED" }),
      }),
    );
  });

  it("flips user to CANCELLED on past_due/unpaid", async () => {
    const { db } = await import("@/lib/db");
    for (const status of ["past_due", "unpaid", "incomplete_expired"]) {
      vi.clearAllMocks();
      mockConstructEvent.mockReturnValue({
        id: `evt_${status}`,
        type: "customer.subscription.updated",
        data: {
          object: { id: "sub_abc", customer: "cus_123", status, metadata: { userId: "u1" } },
        },
      });
      vi.mocked(db.user.findUnique).mockResolvedValue({ id: "u1" } as never);

      const res = await POST(webhookReq("{}"));
      expect(res.status).toBe(200);
      expect(db.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ paymentStatus: "CANCELLED" }) }),
      );
    }
  });

  it("ignores `incomplete` status (payment still authorizing)", async () => {
    const { db } = await import("@/lib/db");
    mockConstructEvent.mockReturnValue({
      id: "evt_inc",
      type: "customer.subscription.updated",
      data: {
        object: { id: "sub_abc", customer: "cus_123", status: "incomplete", metadata: { userId: "u1" } },
      },
    });
    vi.mocked(db.user.findUnique).mockResolvedValue({ id: "u1" } as never);

    const res = await POST(webhookReq("{}"));
    expect(res.status).toBe(200);
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("sets CANCELLED on subscription.deleted", async () => {
    const { db } = await import("@/lib/db");
    mockConstructEvent.mockReturnValue({
      id: "evt_del",
      type: "customer.subscription.deleted",
      data: {
        object: { id: "sub_abc", customer: "cus_123", metadata: { userId: "u1" } },
      },
    });
    vi.mocked(db.user.findUnique).mockResolvedValue({ id: "u1" } as never);

    const res = await POST(webhookReq("{}"));
    expect(res.status).toBe(200);
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { paymentStatus: "CANCELLED" } }),
    );
  });

  it("acknowledges unknown event types without writing", async () => {
    const { db } = await import("@/lib/db");
    mockConstructEvent.mockReturnValue({
      id: "evt_unknown",
      type: "invoice.created",
      data: { object: {} },
    });
    const res = await POST(webhookReq("{}"));
    expect(res.status).toBe(200);
    expect(db.user.update).not.toHaveBeenCalled();
  });
});
