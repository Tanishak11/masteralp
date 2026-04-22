import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      count: vi.fn(),
      groupBy: vi.fn(),
      findMany: vi.fn(),
    },
    university: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
    course: { count: vi.fn() },
    assessment: { count: vi.fn() },
    assessmentAttempt: { count: vi.fn() },
    assessmentClassReview: { count: vi.fn() },
    learningEvent: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
    $queryRawUnsafe: vi.fn(),
  },
}));

type OpsMetrics = typeof import("@/lib/services/ops-metrics");
let ops: OpsMetrics;

beforeAll(async () => {
  ops = await import("@/lib/services/ops-metrics");
});

describe("getPlatformCounts", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns zeros when the platform is empty", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.count).mockResolvedValue(0);
    vi.mocked(db.user.groupBy).mockResolvedValue([] as never);
    vi.mocked(db.university.count).mockResolvedValue(0);
    vi.mocked(db.course.count).mockResolvedValue(0);
    vi.mocked(db.assessment.count).mockResolvedValue(0);
    vi.mocked(db.assessmentAttempt.count).mockResolvedValue(0);
    vi.mocked(db.assessmentClassReview.count).mockResolvedValue(0);

    const out = await ops.getPlatformCounts();
    expect(out.users).toBe(0);
    expect(out.professors).toBe(0);
    expect(out.staff).toBe(0);
    expect(out.universities).toBe(0);
  });

  it("splits users by role correctly", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.count)
      .mockResolvedValueOnce(10) // active
      .mockResolvedValueOnce(2); // archived
    vi.mocked(db.user.groupBy).mockResolvedValue([
      { role: "PROFESSOR", _count: { id: 2 } },
      { role: "STUDENT", _count: { id: 6 } },
      { role: "UNIVERSITY_ADMIN", _count: { id: 1 } },
      { role: "MASTERALP_STAFF", _count: { id: 1 } },
    ] as never);
    vi.mocked(db.university.count).mockResolvedValue(1);
    vi.mocked(db.course.count).mockResolvedValue(3);
    vi.mocked(db.assessment.count).mockResolvedValue(7);
    vi.mocked(db.assessmentAttempt.count).mockResolvedValue(20);
    vi.mocked(db.assessmentClassReview.count).mockResolvedValue(2);

    const out = await ops.getPlatformCounts();
    expect(out.users).toBe(10);
    expect(out.archivedUsers).toBe(2);
    expect(out.professors).toBe(2);
    expect(out.students).toBe(6);
    expect(out.admins).toBe(1);
    expect(out.staff).toBe(1);
    expect(out.universities).toBe(1);
    expect(out.courses).toBe(3);
    expect(out.assessments).toBe(7);
    expect(out.attempts).toBe(20);
    expect(out.classReviews).toBe(2);
  });
});

describe("getActivityWindow", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns zeroed counts for an empty window", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.count).mockResolvedValue(0);
    vi.mocked(db.assessmentAttempt.count).mockResolvedValue(0);
    vi.mocked(db.learningEvent.count).mockResolvedValue(0);
    vi.mocked(db.learningEvent.findMany).mockResolvedValue([] as never);

    const w = await ops.getActivityWindow(7);
    expect(w.sinceDays).toBe(7);
    expect(w.newUsers).toBe(0);
    expect(w.newAttempts).toBe(0);
    expect(w.activeUsers).toBe(0);
  });

  it("counts distinct active users via learning events", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.count).mockResolvedValue(3);
    vi.mocked(db.assessmentAttempt.count).mockResolvedValue(5);
    vi.mocked(db.learningEvent.count).mockResolvedValue(42);
    vi.mocked(db.learningEvent.findMany).mockResolvedValue([
      { userId: "a" },
      { userId: "b" },
      { userId: "c" },
    ] as never);

    const w = await ops.getActivityWindow(7);
    expect(w.newUsers).toBe(3);
    expect(w.newAttempts).toBe(5);
    expect(w.learningEvents).toBe(42);
    expect(w.activeUsers).toBe(3);
  });
});

describe("getRevenueSnapshot", () => {
  beforeEach(() => vi.clearAllMocks());

  it("classifies users across paymentStatus buckets and computes MRR", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.groupBy).mockResolvedValue([
      { paymentStatus: "PAID", _count: { id: 4 } },
      { paymentStatus: "UNPAID", _count: { id: 2 } },
      { paymentStatus: "CANCELLED", _count: { id: 1 } },
      { paymentStatus: "EXEMPT", _count: { id: 3 } },
    ] as never);

    const snap = await ops.getRevenueSnapshot();
    expect(snap.statusCounts.PAID).toBe(4);
    expect(snap.statusCounts.UNPAID).toBe(2);
    // 4 paying × $49 = $196 MRR, × 12 = $2,352 ARR.
    expect(snap.estimatedMonthlyUsd).toBe(4 * snap.seatPriceUsd);
    expect(snap.estimatedAnnualUsd).toBe(4 * snap.seatPriceUsd * 12);
  });

  it("defaults to zero when nothing is paid", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.user.groupBy).mockResolvedValue([
      { paymentStatus: "UNPAID", _count: { id: 5 } },
    ] as never);

    const snap = await ops.getRevenueSnapshot();
    expect(snap.estimatedMonthlyUsd).toBe(0);
    expect(snap.statusCounts.PAID).toBeUndefined();
  });
});
