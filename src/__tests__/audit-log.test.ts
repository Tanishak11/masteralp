import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  db: { auditLog: { create: vi.fn() } },
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

let recordAuditEvent: typeof import(
  "@/lib/audit-log"
).recordAuditEvent;
let auditCtxFromRequest: typeof import(
  "@/lib/audit-log"
).auditCtxFromRequest;

beforeAll(async () => {
  const mod = await import("@/lib/audit-log");
  recordAuditEvent = mod.recordAuditEvent;
  auditCtxFromRequest = mod.auditCtxFromRequest;
});

describe("recordAuditEvent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("writes a row with all the supplied fields", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.auditLog.create).mockResolvedValue({} as never);

    await recordAuditEvent({
      actorId: "user-1",
      actorRole: "PROFESSOR",
      entity: "USER",
      entityId: "user-2",
      action: "PASSWORD_RESET",
      metadata: { foo: "bar" },
      ip: "203.0.113.4",
      userAgent: "Mozilla/5.0 …",
    });

    expect(db.auditLog.create).toHaveBeenCalledWith({
      data: {
        actorId: "user-1",
        actorRole: "PROFESSOR",
        entity: "USER",
        entityId: "user-2",
        action: "PASSWORD_RESET",
        metadata: { foo: "bar" },
        ip: "203.0.113.4",
        userAgent: "Mozilla/5.0 …",
      },
    });
  });

  it("omits metadata when empty", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.auditLog.create).mockResolvedValue({} as never);
    await recordAuditEvent({
      entity: "USER",
      action: "SIGN_OUT",
      metadata: {},
    });
    const args = vi.mocked(db.auditLog.create).mock.calls[0]?.[0];
    expect(args?.data.metadata).toBeUndefined();
  });

  it("never throws even when the DB write blows up", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.auditLog.create).mockRejectedValue(
      new Error("connection refused"),
    );
    await expect(
      recordAuditEvent({
        entity: "USER",
        action: "SIGN_IN",
      }),
    ).resolves.toBeUndefined();
  });
});

describe("auditCtxFromRequest", () => {
  it("prefers x-forwarded-for first hop, falls back to x-real-ip", () => {
    const a = auditCtxFromRequest(
      new Request("http://localhost", {
        headers: {
          "x-forwarded-for": "203.0.113.4, 10.0.0.1",
          "user-agent": "ua-1",
        },
      }),
    );
    expect(a.ip).toBe("203.0.113.4");
    expect(a.userAgent).toBe("ua-1");

    const b = auditCtxFromRequest(
      new Request("http://localhost", {
        headers: {
          "x-real-ip": "198.51.100.7",
          "user-agent": "ua-2",
        },
      }),
    );
    expect(b.ip).toBe("198.51.100.7");
    expect(b.userAgent).toBe("ua-2");
  });

  it("returns nulls when no headers are present", () => {
    const ctx = auditCtxFromRequest(new Request("http://localhost"));
    expect(ctx.ip).toBeNull();
    expect(ctx.userAgent).toBeNull();
  });
});
