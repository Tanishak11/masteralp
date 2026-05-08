import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("@/lib/db", () => ({
  db: {
    enrollment: { findMany: vi.fn() },
    studySession: { findMany: vi.fn() },
    course: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/services/preferences", () => ({
  getPreferences: vi.fn(),
}));

// council/dispatch is imported transitively by learner-profile.ts; stub it so
// unit tests don't try to bring in the real LLM client.
vi.mock("@/lib/agents/council/dispatch", () => ({
  councilCall: vi.fn(),
}));

import { db } from "@/lib/db";
import { getPreferences } from "@/lib/services/preferences";
import { getStudentCohortComparison } from "@/lib/services/learner-profile";

const enrollmentFindMany = db.enrollment.findMany as ReturnType<typeof vi.fn>;
const sessionFindMany = db.studySession.findMany as ReturnType<typeof vi.fn>;
const courseFindUnique = db.course.findUnique as ReturnType<typeof vi.fn>;
const prefsMock = getPreferences as ReturnType<typeof vi.fn>;

const STUDENT_ID = "student-1";
const COURSE_ID = "course-1";

/** Build N completed sessions for studentId with `meanMinutes` mean
 *  duration. Each session is `meanMinutes` minutes long; the cap +
 *  zero-floor checks in the service don't kick in for these inputs. */
function buildSessions(
  studentId: string,
  count: number,
  meanMinutes: number,
): Array<{ studentId: string; startedAt: Date; completedAt: Date }> {
  const out = [];
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    const startedAt = new Date(now - (i + 1) * 86_400_000);
    const completedAt = new Date(startedAt.getTime() + meanMinutes * 60_000);
    out.push({ studentId, startedAt, completedAt });
  }
  return out;
}

beforeEach(() => {
  enrollmentFindMany.mockReset();
  sessionFindMany.mockReset();
  courseFindUnique.mockReset();
  prefsMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("getStudentCohortComparison", () => {
  it("returns null when the student has not opted in", async () => {
    prefsMock.mockResolvedValueOnce({ cohortComparisonOptIn: false });

    const result = await getStudentCohortComparison({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
    });
    expect(result).toBeNull();
    // Short-circuits before any DB call.
    expect(enrollmentFindMany).not.toHaveBeenCalled();
  });

  it("returns null when the student isn't enrolled in the course", async () => {
    prefsMock.mockResolvedValueOnce({ cohortComparisonOptIn: true });
    enrollmentFindMany.mockResolvedValueOnce([
      { studentId: "other-1" },
      { studentId: "other-2" },
    ]);

    const result = await getStudentCohortComparison({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
    });
    expect(result).toBeNull();
  });

  it("returns null when fewer than 5 peers have enough sessions", async () => {
    prefsMock.mockResolvedValueOnce({ cohortComparisonOptIn: true });
    // Student + 3 peers — only 3 OTHER peers, below MIN_COHORT_PEERS=5.
    enrollmentFindMany.mockResolvedValueOnce([
      { studentId: STUDENT_ID },
      { studentId: "peer-a" },
      { studentId: "peer-b" },
      { studentId: "peer-c" },
    ]);
    sessionFindMany.mockResolvedValueOnce([
      ...buildSessions(STUDENT_ID, 5, 30),
      ...buildSessions("peer-a", 5, 20),
      ...buildSessions("peer-b", 5, 40),
      ...buildSessions("peer-c", 5, 50),
    ]);

    const result = await getStudentCohortComparison({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
    });
    expect(result).toBeNull();
  });

  it("returns null when the student themselves has fewer than 5 sessions", async () => {
    prefsMock.mockResolvedValueOnce({ cohortComparisonOptIn: true });
    enrollmentFindMany.mockResolvedValueOnce([
      { studentId: STUDENT_ID },
      { studentId: "peer-a" },
      { studentId: "peer-b" },
      { studentId: "peer-c" },
      { studentId: "peer-d" },
      { studentId: "peer-e" },
      { studentId: "peer-f" },
    ]);
    // Student has only 4 sessions; six peers have 5+ each.
    sessionFindMany.mockResolvedValueOnce([
      ...buildSessions(STUDENT_ID, 4, 30),
      ...buildSessions("peer-a", 5, 10),
      ...buildSessions("peer-b", 5, 20),
      ...buildSessions("peer-c", 5, 30),
      ...buildSessions("peer-d", 5, 40),
      ...buildSessions("peer-e", 5, 50),
      ...buildSessions("peer-f", 5, 60),
    ]);

    const result = await getStudentCohortComparison({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
    });
    expect(result).toBeNull();
  });

  it("returns positive delta + above-median description when the student studies longer than the median peer", async () => {
    prefsMock.mockResolvedValueOnce({ cohortComparisonOptIn: true });
    enrollmentFindMany.mockResolvedValueOnce([
      { studentId: STUDENT_ID },
      { studentId: "peer-a" },
      { studentId: "peer-b" },
      { studentId: "peer-c" },
      { studentId: "peer-d" },
      { studentId: "peer-e" },
    ]);
    // Means: student 50, peers 10/20/30/40/60. Sorted asc:
    // [10, 20, 30, 40, 50, 60]; median index 3 = 40; student rank 4
    // → percentile 80; deltaPct = round((50-40)/40 * 100) = 25.
    sessionFindMany.mockResolvedValueOnce([
      ...buildSessions(STUDENT_ID, 5, 50),
      ...buildSessions("peer-a", 5, 10),
      ...buildSessions("peer-b", 5, 20),
      ...buildSessions("peer-c", 5, 30),
      ...buildSessions("peer-d", 5, 40),
      ...buildSessions("peer-e", 5, 60),
    ]);
    courseFindUnique.mockResolvedValueOnce({ title: "BUS 284" });

    const result = await getStudentCohortComparison({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
    });
    expect(result).not.toBeNull();
    expect(result?.metric).toBe("focus");
    expect(result?.studentPercentile).toBe(80);
    expect(result?.description).toContain("25%");
    expect(result?.description).toContain("longer per session");
    expect(result?.description).toContain("BUS 284");
  });

  it("returns negative delta + below-median description when the student studies shorter than the median peer", async () => {
    prefsMock.mockResolvedValueOnce({ cohortComparisonOptIn: true });
    enrollmentFindMany.mockResolvedValueOnce([
      { studentId: STUDENT_ID },
      { studentId: "peer-a" },
      { studentId: "peer-b" },
      { studentId: "peer-c" },
      { studentId: "peer-d" },
      { studentId: "peer-e" },
    ]);
    // Means: student 20, peers 30/40/50/60/70. Sorted asc:
    // [20, 30, 40, 50, 60, 70]; median = 50; student rank 0
    // → percentile 0; deltaPct = round((20-50)/50 * 100) = -60.
    sessionFindMany.mockResolvedValueOnce([
      ...buildSessions(STUDENT_ID, 5, 20),
      ...buildSessions("peer-a", 5, 30),
      ...buildSessions("peer-b", 5, 40),
      ...buildSessions("peer-c", 5, 50),
      ...buildSessions("peer-d", 5, 60),
      ...buildSessions("peer-e", 5, 70),
    ]);
    courseFindUnique.mockResolvedValueOnce({ title: "Computer Architecture" });

    const result = await getStudentCohortComparison({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
    });
    expect(result).not.toBeNull();
    expect(result?.studentPercentile).toBe(0);
    expect(result?.description).toContain("60% shorter");
    expect(result?.description).toContain("neither good nor bad");
    expect(result?.description).toContain("Computer Architecture");
  });

  it("falls back to a neutral course label when the course row can't be loaded", async () => {
    prefsMock.mockResolvedValueOnce({ cohortComparisonOptIn: true });
    enrollmentFindMany.mockResolvedValueOnce([
      { studentId: STUDENT_ID },
      { studentId: "peer-a" },
      { studentId: "peer-b" },
      { studentId: "peer-c" },
      { studentId: "peer-d" },
      { studentId: "peer-e" },
    ]);
    sessionFindMany.mockResolvedValueOnce([
      ...buildSessions(STUDENT_ID, 5, 40),
      ...buildSessions("peer-a", 5, 10),
      ...buildSessions("peer-b", 5, 20),
      ...buildSessions("peer-c", 5, 30),
      ...buildSessions("peer-d", 5, 50),
      ...buildSessions("peer-e", 5, 60),
    ]);
    courseFindUnique.mockResolvedValueOnce(null);

    const result = await getStudentCohortComparison({
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
    });
    expect(result?.description).toContain("this course");
  });
});
