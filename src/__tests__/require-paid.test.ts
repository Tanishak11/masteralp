import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

// next.redirect() throws a sentinel Error — emulate it so we can assert on `reason`.
const mockRedirect = vi.fn((path: string) => {
  const err = new Error(`REDIRECT:${path}`);
  throw err;
});
vi.mock("next/navigation", () => ({
  redirect: (path: string) => mockRedirect(path),
}));

const mockAuth = vi.fn();
vi.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));

vi.mock("@/lib/db", () => ({
  db: { user: { findUnique: vi.fn() } },
}));

let requirePaid: typeof import("@/lib/auth-paid").requirePaid;

beforeAll(async () => {
  const mod = await import("@/lib/auth-paid");
  requirePaid = mod.requirePaid;
});

describe("requirePaid", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects to /login when no session", async () => {
    mockAuth.mockResolvedValue(null);
    await expect(requirePaid()).rejects.toThrow("REDIRECT:/login");
  });

  it("bypasses the paywall for UNIVERSITY_ADMIN regardless of status", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "a1", role: "UNIVERSITY_ADMIN", name: "A", email: "a@x.com" },
    });
    const result = await requirePaid();
    expect(result.user.id).toBe("a1");
    // Does NOT read the DB — admins short-circuit before the status check
    const { db } = await import("@/lib/db");
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });

  it("allows PAID users through", async () => {
    mockAuth.mockResolvedValue({ user: { id: "u1", role: "STUDENT", name: "S", email: "s@x.com" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({ paymentStatus: "PAID" } as never);
    const result = await requirePaid();
    expect(result.user.id).toBe("u1");
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("allows EXEMPT users through", async () => {
    mockAuth.mockResolvedValue({ user: { id: "u1", role: "STUDENT", name: "S", email: "s@x.com" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({ paymentStatus: "EXEMPT" } as never);
    const result = await requirePaid();
    expect(result.user.id).toBe("u1");
  });

  it("redirects UNPAID users to /billing", async () => {
    mockAuth.mockResolvedValue({ user: { id: "u1", role: "STUDENT", name: "S", email: "s@x.com" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({ paymentStatus: "UNPAID" } as never);
    await expect(requirePaid()).rejects.toThrow("REDIRECT:/billing");
  });

  it("redirects CANCELLED users to /billing", async () => {
    mockAuth.mockResolvedValue({ user: { id: "u1", role: "PROFESSOR", name: "P", email: "p@x.com" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue({ paymentStatus: "CANCELLED" } as never);
    await expect(requirePaid()).rejects.toThrow("REDIRECT:/billing");
  });

  it("redirects to /logout if the session user doesn't exist in DB", async () => {
    // Routing through /logout (rather than /login) clears the stale cookie
    // first; otherwise middleware would bounce the user back into a loop.
    mockAuth.mockResolvedValue({ user: { id: "ghost", role: "STUDENT", name: "G", email: "g@x.com" } });
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.findUnique).mockResolvedValue(null);
    await expect(requirePaid()).rejects.toThrow("REDIRECT:/logout");
  });
});
