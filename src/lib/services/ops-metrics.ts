import { db } from "@/lib/db";

/**
 * Cross-tenant metric helpers for the MasterAlp `/ops` dashboard.
 *
 * Every function here is intentionally tenant-agnostic: no `universityId`
 * filter is ever applied. Caller code under `src/app/ops/**` assumes the
 * caller has `MASTERALP_STAFF` (enforced by `requireOpsStaff`).
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Estimated per-seat monthly plan price in USD. Used only for "estimated MRR"
// on the revenue page. Swap for real Stripe-pulled plan pricing later.
const ESTIMATED_SEAT_PRICE_USD = 49;

export interface PlatformCounts {
  users: number;
  professors: number;
  students: number;
  teachingAssistants: number;
  admins: number;
  staff: number;
  archivedUsers: number;
  universities: number;
  courses: number;
  assessments: number;
  attempts: number;
  classReviews: number;
}

export async function getPlatformCounts(): Promise<PlatformCounts> {
  const [
    users,
    byRole,
    archivedUsers,
    universities,
    courses,
    assessments,
    attempts,
    classReviews,
  ] = await Promise.all([
    db.user.count({ where: { deletedAt: null } }),
    db.user.groupBy({
      by: ["role"],
      where: { deletedAt: null },
      _count: { id: true },
    }),
    db.user.count({ where: { deletedAt: { not: null } } }),
    db.university.count(),
    db.course.count(),
    db.assessment.count(),
    db.assessmentAttempt.count(),
    db.assessmentClassReview.count(),
  ]);

  const countFor = (role: string) =>
    byRole.find((r) => r.role === role)?._count.id ?? 0;

  return {
    users,
    professors: countFor("PROFESSOR"),
    students: countFor("STUDENT"),
    teachingAssistants: countFor("TEACHING_ASSISTANT"),
    admins: countFor("UNIVERSITY_ADMIN"),
    staff: countFor("MASTERALP_STAFF"),
    archivedUsers,
    universities,
    courses,
    assessments,
    attempts,
    classReviews,
  };
}

export interface ActivityWindow {
  sinceDays: number;
  newUsers: number;
  newAttempts: number;
  learningEvents: number;
  activeUsers: number;
}

export async function getActivityWindow(
  sinceDays: number
): Promise<ActivityWindow> {
  const since = new Date(Date.now() - sinceDays * MS_PER_DAY);

  const [newUsers, newAttempts, learningEvents, activeUsersAgg] =
    await Promise.all([
      db.user.count({
        where: { createdAt: { gte: since }, deletedAt: null },
      }),
      db.assessmentAttempt.count({ where: { createdAt: { gte: since } } }),
      db.learningEvent.count({ where: { createdAt: { gte: since } } }),
      db.learningEvent.findMany({
        where: { createdAt: { gte: since } },
        distinct: ["userId"],
        select: { userId: true },
      }),
    ]);

  return {
    sinceDays,
    newUsers,
    newAttempts,
    learningEvents,
    activeUsers: activeUsersAgg.length,
  };
}

export interface UniversitySnapshot {
  id: string;
  name: string;
  slug: string;
  createdAt: Date;
  userCount: number;
  professorCount: number;
  studentCount: number;
  adminCount: number;
  courseCount: number;
  activeLast7d: number;
  paying: number;
  unpaid: number;
  estimatedMonthlyUsd: number;
}

export async function getUniversitiesSnapshot(): Promise<UniversitySnapshot[]> {
  const unis = await db.university.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      createdAt: true,
      _count: { select: { users: true, courses: true } },
    },
  });
  if (unis.length === 0) return [];

  const ids = unis.map((u) => u.id);
  const since7 = new Date(Date.now() - 7 * MS_PER_DAY);

  // Per-university role + payment breakdown. Two groupBy calls, single roundtrip each.
  const [roleBreak, payBreak, activeAgg] = await Promise.all([
    db.user.groupBy({
      by: ["universityId", "role"],
      where: { universityId: { in: ids }, deletedAt: null },
      _count: { id: true },
    }),
    db.user.groupBy({
      by: ["universityId", "paymentStatus"],
      where: { universityId: { in: ids }, deletedAt: null },
      _count: { id: true },
    }),
    // Active users per university via learning events in the last 7d.
    // Join through users to map each event to a university.
    db.$queryRawUnsafe<Array<{ universityId: string; count: bigint }>>(
      `SELECT u."universityId", COUNT(DISTINCT le."userId")::bigint AS count
       FROM "learning_events" le
       JOIN "users" u ON u.id = le."userId"
       WHERE le."createdAt" >= $1 AND u."universityId" = ANY($2::text[])
       GROUP BY u."universityId"`,
      since7,
      ids
    ),
  ]);

  const activeByUni = new Map<string, number>();
  for (const r of activeAgg) {
    activeByUni.set(r.universityId, Number(r.count));
  }

  return unis.map((u) => {
    const rolesAt = roleBreak.filter((r) => r.universityId === u.id);
    const paysAt = payBreak.filter((p) => p.universityId === u.id);
    const prof = rolesAt.find((r) => r.role === "PROFESSOR")?._count.id ?? 0;
    const stud = rolesAt.find((r) => r.role === "STUDENT")?._count.id ?? 0;
    const adm = rolesAt.find((r) => r.role === "UNIVERSITY_ADMIN")?._count.id ?? 0;
    const paying = paysAt.find((p) => p.paymentStatus === "PAID")?._count.id ?? 0;
    const unpaid = paysAt.find((p) => p.paymentStatus === "UNPAID")?._count.id ?? 0;

    return {
      id: u.id,
      name: u.name,
      slug: u.slug,
      createdAt: u.createdAt,
      userCount: u._count.users,
      professorCount: prof,
      studentCount: stud,
      adminCount: adm,
      courseCount: u._count.courses,
      activeLast7d: activeByUni.get(u.id) ?? 0,
      paying,
      unpaid,
      estimatedMonthlyUsd: paying * ESTIMATED_SEAT_PRICE_USD,
    };
  });
}

export interface RevenueSnapshot {
  statusCounts: Record<string, number>;
  estimatedMonthlyUsd: number;
  estimatedAnnualUsd: number;
  seatPriceUsd: number;
}

export async function getRevenueSnapshot(): Promise<RevenueSnapshot> {
  const byStatus = await db.user.groupBy({
    by: ["paymentStatus"],
    where: { deletedAt: null },
    _count: { id: true },
  });
  const statusCounts: Record<string, number> = {};
  let paying = 0;
  for (const row of byStatus) {
    statusCounts[row.paymentStatus] = row._count.id;
    if (row.paymentStatus === "PAID") paying = row._count.id;
  }
  const mrr = paying * ESTIMATED_SEAT_PRICE_USD;
  return {
    statusCounts,
    estimatedMonthlyUsd: mrr,
    estimatedAnnualUsd: mrr * 12,
    seatPriceUsd: ESTIMATED_SEAT_PRICE_USD,
  };
}

export interface HealthSnapshot {
  status: "ok" | "degraded" | "down" | "unknown";
  fetchedAt: Date;
  raw: unknown;
  error?: string;
}

/**
 * Server-side fetch of our own /api/health endpoint. Used by /ops/health.
 * Intentionally NOT memoized — each page render pulls fresh state.
 */
export async function getHealthSnapshot(baseUrl: string): Promise<HealthSnapshot> {
  try {
    const res = await fetch(`${baseUrl}/api/health`, {
      cache: "no-store",
      headers: { "x-ops-dashboard": "1" },
    });
    const raw = await res.json().catch(() => null);
    const status =
      res.status === 200
        ? "ok"
        : res.status === 503
        ? "down"
        : "degraded";
    return { status, fetchedAt: new Date(), raw };
  } catch (err) {
    return {
      status: "unknown",
      fetchedAt: new Date(),
      raw: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
