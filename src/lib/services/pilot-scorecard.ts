import { db } from "@/lib/db";

// ───────────────────────────────────────────────────────────────────────────
//  Pilot Scorecard
//
//  Computes the metrics that define MasterAlp pilot success for a given course
//  (Fall 2026 CS 47 with Prof. Paravastu). See docs/pilot-scorecard.md for
//  the full metric definitions, agreed targets, and how baselines were
//  collected from Prof. Paravastu's prior cohorts.
//
//  Design notes:
//   - Returns a typed array of MetricRow rather than a flat object so the
//     rendering page is data-driven and adding a new metric doesn't require
//     UI changes.
//   - "no-data" status is used pre-pilot so the page is meaningful TODAY
//     (April 2026) — empty bars rather than a 500.
//   - Baselines are static config (per-course in BASELINES) so we can
//     hand-edit them as Prof. Paravastu provides numbers, without a DB
//     migration.
// ───────────────────────────────────────────────────────────────────────────

export type MetricStatus =
  | "on-track" // ≥ target
  | "at-risk" // within 80% of target
  | "off-track" // < 80% of target
  | "no-data" // not enough data yet (pre-pilot or empty cohort)
  | "pending"; // can't be computed automatically (e.g. NPS)

export interface MetricRow {
  id: string;
  label: string;
  description: string;
  /** Computed current value, or null if no data. Numeric only — formatting handled by `format`. */
  value: number | null;
  /** Optional baseline (prior cohort or pre-pilot snapshot). */
  baseline: number | null;
  baselineLabel: string | null;
  /** Target value defining "on-track". */
  target: number | null;
  /** "%" or " min" etc. — appended in the page renderer. */
  unit: string;
  /** Higher = better. When false, a lower value is better (e.g. dropout rate). */
  higherIsBetter: boolean;
  status: MetricStatus;
  /** Optional manual note shown under the metric — for "pending" rows etc. */
  note?: string;
}

export interface PilotScorecard {
  course: { id: string; title: string; code: string };
  generatedAt: string;
  metrics: MetricRow[];
  // Headline rollup for the page header
  summary: {
    onTrack: number;
    atRisk: number;
    offTrack: number;
    pending: number;
    noData: number;
  };
}

// ─── Baselines (hand-edited) ──────────────────────────────────────────
//
// Format: keyed by course code. As Prof. Paravastu (or any pilot prof)
// shares prior-cohort numbers, fill them in here. When a value is null,
// the scorecard renders "Baseline: pending" rather than guessing.
//
// CS 47 baseline gathering plan: see docs/pilot-scorecard.md §"Baselines".
const BASELINES: Record<string, Partial<Record<string, { value: number; label: string }>>> = {
  "CS 47": {
    // Examples of what we'd populate once Prof. Paravastu provides:
    // averageFinalScore: { value: 67, label: "CS 47 Fall 2025 cohort" },
    // courseCompletionRate: { value: 88, label: "CS 47 Fall 2025 cohort" },
  },
};

// ─── Targets (agreed at pilot kickoff — change here, not in the page) ──
const TARGETS = {
  weeklyActiveShare: 70, // % of enrolled students active in any 7d window
  studyPlanAdoption: 60, // % of enrolled students with an active plan
  sessionCompletionRate: 75, // % of started sessions that complete
  medianMasteryGain: 15, // points (0..100 scale) above baseline
  misconceptionResolution: 50, // % of detected misconceptions resolved
  averageFinalScore: 75, // % — pre-pilot baseline + targeted lift
  calibrationScore: 65, // 0..100 — well-calibrated share
  npsScore: 40, // 0..100 — Promoters minus Detractors, scaled
};

export async function computePilotScorecard(
  courseId: string
): Promise<PilotScorecard> {
  const course = await db.course.findUniqueOrThrow({
    where: { id: courseId },
    select: { id: true, title: true, code: true },
  });

  const baselines = BASELINES[course.code] ?? {};
  const now = Date.now();
  const sevenDaysAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
  const semesterStart = new Date(now - 60 * 24 * 60 * 60 * 1000); // ~ pilot start window

  const enrollments = await db.enrollment.findMany({
    where: { courseId },
    select: { studentId: true },
  });
  const studentIds = enrollments.map((e) => e.studentId);
  const totalStudents = enrollments.length;

  if (totalStudents === 0) {
    return {
      course,
      generatedAt: new Date().toISOString(),
      metrics: defaultMetrics(baselines),
      summary: { onTrack: 0, atRisk: 0, offTrack: 0, pending: 0, noData: 8 },
    };
  }

  const [
    weeklyActive,
    activePlans,
    sessions,
    topicMastery,
    conceptMastery,
    finalAttempts,
    calibrationScores,
  ] = await Promise.all([
    db.learningEvent.findMany({
      where: {
        courseId,
        userId: { in: studentIds },
        createdAt: { gte: sevenDaysAgo },
      },
      select: { userId: true },
      distinct: ["userId"],
    }),
    db.studyPlan.findMany({
      where: {
        courseId,
        studentId: { in: studentIds },
        status: "ACTIVE",
      },
      select: { studentId: true },
      distinct: ["studentId"],
    }),
    db.studySession.findMany({
      where: {
        courseId,
        studentId: { in: studentIds },
        startedAt: { gte: semesterStart },
      },
      select: { status: true },
    }),
    db.topicMastery.findMany({
      where: { courseId, studentId: { in: studentIds } },
      select: { studentId: true, topicId: true, score: true, history: true },
    }),
    db.conceptMastery.findMany({
      where: { courseId, studentId: { in: studentIds } },
      select: { hasMisconceptions: true, history: true },
    }),
    db.assessmentAttempt.findMany({
      where: {
        assessment: { courseId },
        studentId: { in: studentIds },
        status: "GRADED",
        percentage: { not: null },
      },
      select: { percentage: true },
    }),
    db.calibrationScore.findMany({
      where: { courseId, studentId: { in: studentIds } },
      select: {
        score: true,
        wellCalibratedCount: true,
        totalResponses: true,
      },
    }),
  ]);

  // Engagement ─────────────────────────────────────────────────────────
  const weeklyActiveShare = (weeklyActive.length / totalStudents) * 100;

  // Adoption ───────────────────────────────────────────────────────────
  const studyPlanAdoption = (activePlans.length / totalStudents) * 100;

  // Session completion ─────────────────────────────────────────────────
  const sessionsStarted = sessions.length;
  const sessionsCompleted = sessions.filter(
    (s) => s.status === "COMPLETED"
  ).length;
  const sessionCompletionRate =
    sessionsStarted > 0 ? (sessionsCompleted / sessionsStarted) * 100 : null;

  // Mastery growth ─────────────────────────────────────────────────────
  // Per-student delta = current avg topic mastery - earliest history value.
  // Median across students. Falls through to null if no history snapshots.
  const masteryGains: number[] = [];
  const studentTopicScores = new Map<string, { current: number[]; earliest: number[] }>();
  for (const tm of topicMastery) {
    const entry = studentTopicScores.get(tm.studentId) ?? {
      current: [],
      earliest: [],
    };
    entry.current.push(tm.score);
    const earliest = firstHistoryScore(tm.history);
    if (earliest != null) entry.earliest.push(earliest);
    studentTopicScores.set(tm.studentId, entry);
  }
  for (const { current, earliest } of studentTopicScores.values()) {
    if (current.length === 0 || earliest.length === 0) continue;
    const currentAvg = current.reduce((a, b) => a + b, 0) / current.length;
    const earliestAvg =
      earliest.reduce((a, b) => a + b, 0) / earliest.length;
    masteryGains.push(currentAvg - earliestAvg);
  }
  const medianMasteryGain = masteryGains.length > 0 ? median(masteryGains) : null;

  // Misconception resolution ────────────────────────────────────────────
  // From history: a misconception is "resolved" if it appeared in an
  // earlier snapshot but no longer does. Approximation good enough for
  // the scorecard.
  let misconceptionsEverDetected = 0;
  let misconceptionsResolved = 0;
  for (const cm of conceptMastery) {
    const everHad = cm.hasMisconceptions || historyHadMisconception(cm.history);
    if (!everHad) continue;
    misconceptionsEverDetected++;
    if (!cm.hasMisconceptions) misconceptionsResolved++;
  }
  const misconceptionResolution =
    misconceptionsEverDetected > 0
      ? (misconceptionsResolved / misconceptionsEverDetected) * 100
      : null;

  // Final / overall score ──────────────────────────────────────────────
  const averageFinalScore =
    finalAttempts.length > 0
      ? finalAttempts.reduce((sum, a) => sum + (a.percentage ?? 0), 0) /
        finalAttempts.length
      : null;

  // Calibration ────────────────────────────────────────────────────────
  const calibrationScore =
    calibrationScores.length > 0
      ? (calibrationScores.reduce(
          (sum, c) =>
            sum +
            (c.totalResponses > 0
              ? c.wellCalibratedCount / c.totalResponses
              : 0),
          0
        ) /
          calibrationScores.length) *
        100
      : null;

  const metrics: MetricRow[] = [
    {
      id: "weeklyActiveShare",
      label: "Weekly active students",
      description: "% of enrolled students with any learning event in the last 7 days.",
      value: weeklyActiveShare,
      baseline: null,
      baselineLabel: null,
      target: TARGETS.weeklyActiveShare,
      unit: "%",
      higherIsBetter: true,
      status: judge(weeklyActiveShare, TARGETS.weeklyActiveShare, true),
    },
    {
      id: "studyPlanAdoption",
      label: "Study plan adoption",
      description: "% of enrolled students with an active personalized study plan.",
      value: studyPlanAdoption,
      baseline: null,
      baselineLabel: null,
      target: TARGETS.studyPlanAdoption,
      unit: "%",
      higherIsBetter: true,
      status: judge(studyPlanAdoption, TARGETS.studyPlanAdoption, true),
    },
    {
      id: "sessionCompletionRate",
      label: "Session completion rate",
      description: "% of started study sessions that finish (vs. abandoned).",
      value: sessionCompletionRate,
      baseline: null,
      baselineLabel: null,
      target: TARGETS.sessionCompletionRate,
      unit: "%",
      higherIsBetter: true,
      status: judge(sessionCompletionRate, TARGETS.sessionCompletionRate, true),
    },
    {
      id: "medianMasteryGain",
      label: "Median mastery gain",
      description: "Median per-student improvement in topic mastery from earliest snapshot to today.",
      value: medianMasteryGain,
      baseline: null,
      baselineLabel: null,
      target: TARGETS.medianMasteryGain,
      unit: " pts",
      higherIsBetter: true,
      status: judge(medianMasteryGain, TARGETS.medianMasteryGain, true),
    },
    {
      id: "misconceptionResolution",
      label: "Misconception resolution",
      description: "% of misconceptions ever detected that have since been resolved.",
      value: misconceptionResolution,
      baseline: null,
      baselineLabel: null,
      target: TARGETS.misconceptionResolution,
      unit: "%",
      higherIsBetter: true,
      status: judge(misconceptionResolution, TARGETS.misconceptionResolution, true),
    },
    {
      id: "averageFinalScore",
      label: "Average graded score",
      description: "Mean percentage across all graded assessment attempts in the course.",
      value: averageFinalScore,
      baseline: baselines.averageFinalScore?.value ?? null,
      baselineLabel: baselines.averageFinalScore?.label ?? null,
      target: TARGETS.averageFinalScore,
      unit: "%",
      higherIsBetter: true,
      status: judge(averageFinalScore, TARGETS.averageFinalScore, true),
    },
    {
      id: "calibrationScore",
      label: "Confidence calibration",
      description: "% of student responses where confidence matched correctness (well-calibrated).",
      value: calibrationScore,
      baseline: null,
      baselineLabel: null,
      target: TARGETS.calibrationScore,
      unit: "%",
      higherIsBetter: true,
      status: judge(calibrationScore, TARGETS.calibrationScore, true),
    },
    {
      id: "npsScore",
      label: "Student NPS",
      description: "End-of-semester survey: Promoters minus Detractors, on a 0–100 scale.",
      value: null,
      baseline: null,
      baselineLabel: null,
      target: TARGETS.npsScore,
      unit: "",
      higherIsBetter: true,
      status: "pending",
      note: "Captured via end-of-semester survey — enter manually after Dec 15.",
    },
  ];

  const summary = {
    onTrack: metrics.filter((m) => m.status === "on-track").length,
    atRisk: metrics.filter((m) => m.status === "at-risk").length,
    offTrack: metrics.filter((m) => m.status === "off-track").length,
    pending: metrics.filter((m) => m.status === "pending").length,
    noData: metrics.filter((m) => m.status === "no-data").length,
  };

  return {
    course,
    generatedAt: new Date().toISOString(),
    metrics,
    summary,
  };
}

// ─── helpers ──────────────────────────────────────────────────────────

function judge(
  value: number | null,
  target: number,
  higherIsBetter: boolean
): MetricStatus {
  if (value == null) return "no-data";
  if (higherIsBetter) {
    if (value >= target) return "on-track";
    if (value >= target * 0.8) return "at-risk";
    return "off-track";
  }
  if (value <= target) return "on-track";
  if (value <= target * 1.2) return "at-risk";
  return "off-track";
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

// History fields are Json — treat conservatively.
function firstHistoryScore(history: unknown): number | null {
  if (!Array.isArray(history) || history.length === 0) return null;
  const first = history[0];
  if (typeof first === "number") return first;
  if (first && typeof first === "object" && "score" in first) {
    const s = (first as { score: unknown }).score;
    return typeof s === "number" ? s : null;
  }
  return null;
}

function historyHadMisconception(history: unknown): boolean {
  if (!Array.isArray(history)) return false;
  return history.some(
    (h) =>
      h &&
      typeof h === "object" &&
      "hasMisconceptions" in h &&
      (h as { hasMisconceptions: unknown }).hasMisconceptions === true
  );
}

function defaultMetrics(
  baselines: Partial<Record<string, { value: number; label: string }>>
): MetricRow[] {
  // Used when course has no enrollments — show structure with no-data.
  const skeleton: Omit<MetricRow, "value" | "status">[] = [
    { id: "weeklyActiveShare", label: "Weekly active students", description: "% of enrolled students with any learning event in the last 7 days.", baseline: null, baselineLabel: null, target: TARGETS.weeklyActiveShare, unit: "%", higherIsBetter: true },
    { id: "studyPlanAdoption", label: "Study plan adoption", description: "% of enrolled students with an active personalized study plan.", baseline: null, baselineLabel: null, target: TARGETS.studyPlanAdoption, unit: "%", higherIsBetter: true },
    { id: "sessionCompletionRate", label: "Session completion rate", description: "% of started study sessions that finish (vs. abandoned).", baseline: null, baselineLabel: null, target: TARGETS.sessionCompletionRate, unit: "%", higherIsBetter: true },
    { id: "medianMasteryGain", label: "Median mastery gain", description: "Median per-student improvement in topic mastery from earliest snapshot to today.", baseline: null, baselineLabel: null, target: TARGETS.medianMasteryGain, unit: " pts", higherIsBetter: true },
    { id: "misconceptionResolution", label: "Misconception resolution", description: "% of misconceptions ever detected that have since been resolved.", baseline: null, baselineLabel: null, target: TARGETS.misconceptionResolution, unit: "%", higherIsBetter: true },
    { id: "averageFinalScore", label: "Average graded score", description: "Mean percentage across all graded assessment attempts in the course.", baseline: baselines.averageFinalScore?.value ?? null, baselineLabel: baselines.averageFinalScore?.label ?? null, target: TARGETS.averageFinalScore, unit: "%", higherIsBetter: true },
    { id: "calibrationScore", label: "Confidence calibration", description: "% of student responses where confidence matched correctness (well-calibrated).", baseline: null, baselineLabel: null, target: TARGETS.calibrationScore, unit: "%", higherIsBetter: true },
    { id: "npsScore", label: "Student NPS", description: "End-of-semester survey: Promoters minus Detractors, on a 0–100 scale.", baseline: null, baselineLabel: null, target: TARGETS.npsScore, unit: "", higherIsBetter: true },
  ];
  return skeleton.map((s) => ({
    ...s,
    value: null,
    status: s.id === "npsScore" ? ("pending" as const) : ("no-data" as const),
  }));
}
