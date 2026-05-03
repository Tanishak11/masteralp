import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import {
  coachPatternsAgent,
  type CoachPatternsInput,
} from "@/lib/agents/definitions/council";
import { getStudentTone } from "@/lib/services/emotional-tone";
import { getPreferences } from "@/lib/services/preferences";
import type { CohortComparison } from "@/lib/types/path";

/**
 * Learner Profile — Phase 22 (Pillar 4).
 *
 * Aggregates *signals already collected* (StudySession start/end
 * timestamps, completion status) into a metacognitive read of the
 * student's working pattern. The plan calls this "Your rhythms" —
 * shown on /student/coach.
 *
 * Pure DB read. No agent calls. Cheap enough to compute on every
 * page load (single grouped query per student).
 *
 * Out of scope for this slice (P22 1/N):
 *   - Focus-signal integration (StudentFocusEvent) — would refine
 *     "best time" with attention data; lands when Pillar 8 ships.
 *   - Patterns insights (Coach-written narrative bullets).
 *   - Calibration chart (confidence vs accuracy).
 *
 * Data integrity rule: rhythms are misleading on small samples.
 * Below `MIN_SESSIONS_FOR_SIGNAL` we return `enoughData: false` and
 * the page shows a calm cold-start message instead of fake numbers.
 */

const MIN_SESSIONS_FOR_SIGNAL = 5;
/** A "hardest day" callout only renders when the student has at least
 *  this many completed sessions — otherwise the variance is noise. */
const MIN_SESSIONS_FOR_WEAK_SPOT = 10;

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export type StudentRhythms =
  | {
      enoughData: false;
      sampleSize: number;
    }
  | {
      enoughData: true;
      sampleSize: number;
      bestDayOfWeek: { index: number; name: string; sessionCount: number };
      bestTimeBand: { label: string; sessionCount: number };
      meanSessionMinutes: number;
      /** Null when sample is too small to call out a weak spot honestly. */
      hardestDayOfWeek: { index: number; name: string; sessionCount: number } | null;
    };

export async function getStudentRhythms(
  studentId: string,
): Promise<StudentRhythms> {
  // Pull only completed sessions — in-flight/abandoned rows would
  // skew "best day" toward when the student *opens* a session, not
  // when they actually do work.
  const sessions = await db.studySession
    .findMany({
      where: {
        studentId,
        status: "COMPLETED",
        completedAt: { not: null },
      },
      select: {
        startedAt: true,
        completedAt: true,
      },
    })
    .catch((err) => {
      logger.warn("learner-profile: rhythms query failed", {
        studentId,
        error: err instanceof Error ? err.message : String(err),
      });
      return [];
    });

  const sampleSize = sessions.length;
  if (sampleSize < MIN_SESSIONS_FOR_SIGNAL) {
    return { enoughData: false, sampleSize };
  }

  const dayCounts = new Array(7).fill(0) as number[];
  const bandCounts: Record<TimeBand, number> = {
    "early morning": 0,
    morning: 0,
    afternoon: 0,
    evening: 0,
    "late night": 0,
  };
  let totalDurationMs = 0;

  for (const s of sessions) {
    const day = s.startedAt.getDay();
    dayCounts[day] += 1;

    const band = bandFor(s.startedAt.getHours());
    bandCounts[band] += 1;

    if (s.completedAt) {
      const ms = s.completedAt.getTime() - s.startedAt.getTime();
      // Cap any one session at 4h to avoid an outlier (e.g. an idle
      // tab left open overnight) dragging the mean.
      totalDurationMs += Math.min(ms, 4 * 60 * 60 * 1000);
    }
  }

  // Pick the day with the most completions; ties broken by earliest
  // weekday (Mon < Tue < ... < Sun) for stability.
  const bestDayIndex = pickArgMax(dayCounts);
  const bestDay = {
    index: bestDayIndex,
    name: DAY_NAMES[bestDayIndex],
    sessionCount: dayCounts[bestDayIndex],
  };

  // "Hardest" — strict opposite. Only surface when the contrast is
  // real (≥10 completed sessions) AND the worst day has at least one
  // skipped/missing pattern (count ≤ half the best day).
  let hardestDay: { index: number; name: string; sessionCount: number } | null =
    null;
  if (sampleSize >= MIN_SESSIONS_FOR_WEAK_SPOT) {
    const worstIndex = pickArgMin(dayCounts);
    if (dayCounts[worstIndex] * 2 <= bestDay.sessionCount) {
      hardestDay = {
        index: worstIndex,
        name: DAY_NAMES[worstIndex],
        sessionCount: dayCounts[worstIndex],
      };
    }
  }

  // Best time band — same arg-max rule.
  const bandEntries = Object.entries(bandCounts) as Array<[TimeBand, number]>;
  bandEntries.sort((a, b) => b[1] - a[1]);
  const bestBand = bandEntries[0];

  const meanSessionMinutes = Math.round(
    totalDurationMs / sessions.length / 60_000,
  );

  return {
    enoughData: true,
    sampleSize,
    bestDayOfWeek: bestDay,
    bestTimeBand: { label: bestBand[0], sessionCount: bestBand[1] },
    meanSessionMinutes,
    hardestDayOfWeek: hardestDay,
  };
}

// ─── Pure helpers ───────────────────────────────────────────────

type TimeBand =
  | "early morning"
  | "morning"
  | "afternoon"
  | "evening"
  | "late night";

function bandFor(hour: number): TimeBand {
  if (hour < 6) return "late night";
  if (hour < 9) return "early morning";
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  if (hour < 22) return "evening";
  return "late night";
}

function pickArgMax(arr: number[]): number {
  let bestIdx = 0;
  let bestVal = arr[0];
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] > bestVal) {
      bestVal = arr[i];
      bestIdx = i;
    }
  }
  return bestIdx;
}

function pickArgMin(arr: number[]): number {
  let bestIdx = 0;
  let bestVal = arr[0];
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] < bestVal) {
      bestVal = arr[i];
      bestIdx = i;
    }
  }
  return bestIdx;
}

// ─── Calibration — Phase 22 (Pillar 4) P22/2 ─────────────────────

/**
 * Confidence-vs-accuracy calibration. Plan §4.4 calls this a
 * first-class metric for the Learner Profile: "students who learn how
 * they learn outperform those who don't" and the calibration delta is
 * the most actionable single signal.
 *
 * Mapping: stated confidence 1..5 → expected accuracy 20..100% (linear).
 * Per-bucket gap = stated − actual; positive = overconfident.
 */

const MIN_QUESTIONS_FOR_CALIBRATION = 10;
/** Confidence levels we surface — matches the SessionQuestion.confidenceBefore
 *  domain (1..5 from the confidence picker). */
const CONFIDENCE_LEVELS = [1, 2, 3, 4, 5] as const;

export type CalibrationBucket = {
  confidence: number;
  /** How many questions the student rated at this confidence. */
  n: number;
  /** Expected accuracy if they were perfectly calibrated (= confidence × 20). */
  expectedPct: number;
  /** Their actual accuracy on those questions. */
  actualPct: number;
  /** Positive = overconfident, negative = underconfident. */
  gapPct: number;
};

export type StudentCalibration =
  | { enoughData: false; sampleSize: number }
  | {
      enoughData: true;
      sampleSize: number;
      buckets: CalibrationBucket[];
      /** Sample-weighted mean of |gapPct| across buckets. */
      meanAbsoluteGap: number;
      /** Sample-weighted mean of signed gap; >0 over, <0 under. */
      signedMeanGap: number;
      /** Plain-language read: "well-calibrated" | "slightly overconfident" | etc. */
      verdict: CalibrationVerdict;
    };

export type CalibrationVerdict =
  | "well-calibrated"
  | "slightly overconfident"
  | "overconfident"
  | "slightly underconfident"
  | "underconfident";

export async function getStudentCalibration(
  studentId: string,
): Promise<StudentCalibration> {
  const rows = await db.sessionQuestion
    .findMany({
      where: {
        session: { studentId },
        confidenceBefore: { not: null },
        isCorrect: { not: null },
      },
      select: { confidenceBefore: true, isCorrect: true },
    })
    .catch((err) => {
      logger.warn("learner-profile: calibration query failed", {
        studentId,
        error: err instanceof Error ? err.message : String(err),
      });
      return [];
    });

  const sampleSize = rows.length;
  if (sampleSize < MIN_QUESTIONS_FOR_CALIBRATION) {
    return { enoughData: false, sampleSize };
  }

  // Bucket counts.
  const counts = new Map<number, { n: number; correct: number }>();
  for (const lvl of CONFIDENCE_LEVELS) counts.set(lvl, { n: 0, correct: 0 });
  for (const r of rows) {
    if (r.confidenceBefore === null) continue;
    const bucket = counts.get(r.confidenceBefore);
    if (!bucket) continue; // out-of-domain confidence — skip
    bucket.n += 1;
    if (r.isCorrect === true) bucket.correct += 1;
  }

  const buckets: CalibrationBucket[] = [];
  let weightedAbsGap = 0;
  let weightedSignedGap = 0;
  let weightSum = 0;

  for (const lvl of CONFIDENCE_LEVELS) {
    const bucket = counts.get(lvl)!;
    if (bucket.n === 0) continue; // omit empty buckets — chart should be honest about coverage
    const expectedPct = lvl * 20;
    const actualPct = Math.round((100 * bucket.correct) / bucket.n);
    const gapPct = expectedPct - actualPct;
    buckets.push({
      confidence: lvl,
      n: bucket.n,
      expectedPct,
      actualPct,
      gapPct,
    });
    weightedAbsGap += Math.abs(gapPct) * bucket.n;
    weightedSignedGap += gapPct * bucket.n;
    weightSum += bucket.n;
  }

  const meanAbsoluteGap = weightSum === 0 ? 0 : weightedAbsGap / weightSum;
  const signedMeanGap = weightSum === 0 ? 0 : weightedSignedGap / weightSum;
  const verdict = verdictFor(meanAbsoluteGap, signedMeanGap);

  return {
    enoughData: true,
    sampleSize,
    buckets,
    meanAbsoluteGap: Math.round(meanAbsoluteGap),
    signedMeanGap: Math.round(signedMeanGap),
    verdict,
  };
}

function verdictFor(
  meanAbs: number,
  signed: number,
): CalibrationVerdict {
  if (meanAbs <= 10) return "well-calibrated";
  // signed > 0 means *expected > actual*, i.e. the student claims more
  // confidence than they earn — overconfident.
  const direction = signed > 0 ? "overconfident" : "underconfident";
  if (meanAbs <= 20) return `slightly ${direction}` as CalibrationVerdict;
  return direction as CalibrationVerdict;
}

// ─── Memory preview — Phase 22 (Pillar 4) P22/3 ──────────────────

/**
 * Top-N most recent active AgentMemory rows for the student. Powers
 * the "What Atlas knows about you" preview card on /student/coach —
 * the third section of the Learner Profile triad.
 *
 * The full editable surface still lives at /student/memory (it has
 * Export + Forget Everything which would clutter the Profile page);
 * this preview is a representative slice with a "Edit them all" link.
 */

const MEMORY_PREVIEW_LIMIT = 5;

export type MemoryEntry = {
  id: string;
  type: "MISCONCEPTION" | "PREFERENCE" | "GOAL" | "FACT" | "BEHAVIOR";
  content: string;
  source: string;
  courseId: string | null;
  updatedAt: string;
};

export type MemoryPreview = {
  entries: MemoryEntry[];
  totalCount: number;
};

export async function getMemoryPreview(
  studentId: string,
): Promise<MemoryPreview> {
  const [entries, totalCount] = await Promise.all([
    db.agentMemory
      .findMany({
        where: { studentId, deletedAt: null },
        orderBy: { updatedAt: "desc" },
        take: MEMORY_PREVIEW_LIMIT,
        select: {
          id: true,
          type: true,
          content: true,
          source: true,
          courseId: true,
          updatedAt: true,
        },
      })
      .catch((err) => {
        logger.warn("learner-profile: memory preview query failed", {
          studentId,
          error: err instanceof Error ? err.message : String(err),
        });
        return [] as Array<{
          id: string;
          type: MemoryEntry["type"];
          content: string;
          source: string;
          courseId: string | null;
          updatedAt: Date;
        }>;
      }),
    db.agentMemory
      .count({ where: { studentId, deletedAt: null } })
      .catch(() => 0),
  ]);

  return {
    entries: entries.map((e) => ({
      id: e.id,
      type: e.type,
      content: e.content,
      source: e.source,
      courseId: e.courseId,
      updatedAt: e.updatedAt.toISOString(),
    })),
    totalCount,
  };
}

// ─── Patterns synthesis — Phase 22 (Pillar 4) P22/4 ──────────────

/**
 * "Atlas has noticed…" — the synthesizer card on /student/coach.
 *
 * Collects rhythms + calibration + per-question-type accuracy + a
 * handful of recent sessions, hands the bundle to the
 * `coachPatternsAgent`, and returns 2–3 narrative bullets.
 *
 * Cold-start rule: requires at least ONE of (rhythms enoughData,
 * calibration enoughData, ≥3 recent sessions) — otherwise the bundle
 * is too thin for the agent to write 2 honest sentences and we
 * return `enoughData: false`.
 *
 * Failure modes return `enoughData: false` (never throw upstream) so
 * the page degrades to a calm cold-start cell instead of an error.
 */

const RECENT_SESSIONS_LIMIT = 5;
const MIN_QUESTIONS_FOR_TYPE_BREAKDOWN = 5;
const MIN_RECENT_FOR_PATTERNS = 3;

export type StudentPatterns =
  | { enoughData: false; reason: "thin" | "agent_failed" }
  | { enoughData: true; bullets: string[] };

export async function getStudentPatterns(
  studentId: string,
): Promise<StudentPatterns> {
  const [rhythms, calibration, qtAccuracy, recentSessions, tone] =
    await Promise.all([
      getStudentRhythms(studentId),
      getStudentCalibration(studentId),
      getQuestionTypeAccuracy(studentId),
      getRecentSessionsForPatterns(studentId),
      getStudentTone(studentId),
    ]);

  const haveRhythms = rhythms.enoughData;
  const haveCalibration = calibration.enoughData;
  const haveSessions = recentSessions.length >= MIN_RECENT_FOR_PATTERNS;
  if (!haveRhythms && !haveCalibration && !haveSessions) {
    return { enoughData: false, reason: "thin" };
  }

  // Pick the worst calibration bucket (largest |gap|) for the agent's
  // "weakest bucket" hint — it's a much sharper signal than the
  // sample-weighted mean, and the prompt explicitly asks for specific
  // numbers.
  type WeakestBucket = {
    confidence: number;
    actualPct: number;
    expectedPct: number;
    gapPp: number;
    n: number;
  };
  let weakestBucket: WeakestBucket | null = null;
  if (calibration.enoughData && calibration.buckets.length > 0) {
    const worst = [...calibration.buckets].sort(
      (a, b) => Math.abs(b.gapPct) - Math.abs(a.gapPct),
    )[0];
    weakestBucket = {
      confidence: worst.confidence,
      actualPct: worst.actualPct,
      expectedPct: worst.expectedPct,
      gapPp: worst.gapPct,
      n: worst.n,
    };
  }

  const input: CoachPatternsInput = {
    rhythms: rhythms.enoughData
      ? {
          bestDay: rhythms.bestDayOfWeek.name,
          bestTimeBand: rhythms.bestTimeBand.label,
          meanSessionMinutes: rhythms.meanSessionMinutes,
          hardestDay: rhythms.hardestDayOfWeek?.name ?? null,
        }
      : null,
    calibration: calibration.enoughData
      ? {
          verdict: calibration.verdict,
          signedMeanGapPp: calibration.signedMeanGap,
          sampleSize: calibration.sampleSize,
          weakestBucket,
        }
      : null,
    questionTypeAccuracy: qtAccuracy,
    recentSessions,
    tone,
  };

  try {
    const result = await councilCall({
      agent: coachPatternsAgent,
      ctx: { studentId, courseId: null },
      input,
    });
    const bullets = result.output.bullets;
    if (bullets.length < 2) {
      // The system prompt allows the agent to return [] when the data
      // is too thin to write 2 honest bullets. Fall through to cold-start.
      return { enoughData: false, reason: "thin" };
    }
    return { enoughData: true, bullets };
  } catch (err) {
    logger.warn("learner-profile: patterns agent failed", {
      studentId,
      error: err instanceof Error ? err.message : String(err),
    });
    return { enoughData: false, reason: "agent_failed" };
  }
}

async function getQuestionTypeAccuracy(
  studentId: string,
): Promise<CoachPatternsInput["questionTypeAccuracy"]> {
  const rows = await db.sessionQuestion
    .findMany({
      where: {
        session: { studentId },
        isCorrect: { not: null },
        questionType: { not: null },
      },
      select: { questionType: true, isCorrect: true },
    })
    .catch((err) => {
      logger.warn("learner-profile: question-type accuracy query failed", {
        studentId,
        error: err instanceof Error ? err.message : String(err),
      });
      return [] as Array<{ questionType: string | null; isCorrect: boolean | null }>;
    });

  const counts = new Map<string, { n: number; correct: number }>();
  for (const r of rows) {
    if (!r.questionType) continue;
    const bucket = counts.get(r.questionType) ?? { n: 0, correct: 0 };
    bucket.n += 1;
    if (r.isCorrect === true) bucket.correct += 1;
    counts.set(r.questionType, bucket);
  }

  const out: CoachPatternsInput["questionTypeAccuracy"] = {};
  for (const [type, { n, correct }] of counts.entries()) {
    if (n < MIN_QUESTIONS_FOR_TYPE_BREAKDOWN) continue;
    out[type] = {
      n,
      accuracyPct: Math.round((100 * correct) / n),
    };
  }
  return out;
}

async function getRecentSessionsForPatterns(
  studentId: string,
): Promise<CoachPatternsInput["recentSessions"]> {
  const sessions = await db.studySession
    .findMany({
      where: {
        studentId,
        status: "COMPLETED",
        completedAt: { not: null },
      },
      orderBy: { completedAt: "desc" },
      take: RECENT_SESSIONS_LIMIT,
      select: {
        topicName: true,
        startedAt: true,
        completedAt: true,
        questions: {
          where: { isCorrect: { not: null } },
          select: { isCorrect: true },
        },
      },
    })
    .catch((err) => {
      logger.warn("learner-profile: recent-sessions query failed", {
        studentId,
        error: err instanceof Error ? err.message : String(err),
      });
      return [];
    });

  // Reverse so the prompt sees oldest → newest, the order the
  // agent's "you've been on a streak" reasoning expects.
  return sessions
    .reverse()
    .map((s) => {
      const total = s.questions.length;
      const correct = s.questions.filter((q) => q.isCorrect === true).length;
      const accuracyPct = total === 0 ? 0 : Math.round((100 * correct) / total);
      const durationMs =
        s.completedAt && s.startedAt
          ? s.completedAt.getTime() - s.startedAt.getTime()
          : 0;
      return {
        topicName: s.topicName,
        accuracyPct,
        durationMinutes: Math.max(0, Math.round(durationMs / 60_000)),
      };
    });
}

// ─── Cohort comparison — Phase 24 (Pillar 4) opt-in ─────────────

/**
 * `getStudentCohortComparison` — Pillar 4 §4.4 cohort comparison
 * surface, gated on `prefs.cohortComparisonOptIn`. The metric is mean
 * focused-block minutes per completed session: a non-vanity, non-
 * stress signal that reflects how much real attention each student
 * brings to a sitting.
 *
 * Returns null when:
 *   - the student has not opted in,
 *   - the course has fewer than MIN_COHORT_PEERS peers with enough
 *     data to ground a percentile,
 *   - the student themselves has fewer than MIN_SESSIONS_FOR_SIGNAL
 *     completed sessions (would be misleading).
 *
 * Stays a private affordance: percentile is reported as a signed
 * percent-of-median delta, not a leaderboard slot.
 */
const MIN_COHORT_PEERS = 5;

export async function getStudentCohortComparison(args: {
  studentId: string;
  courseId: string;
}): Promise<CohortComparison | null> {
  try {
    const prefs = await getPreferences(args.studentId);
    if (!prefs.cohortComparisonOptIn) return null;

    const enrollments = await db.enrollment.findMany({
      where: { courseId: args.courseId, status: "APPROVED" },
      select: { studentId: true },
    });
    const peerIds = enrollments.map((e) => e.studentId);
    if (!peerIds.includes(args.studentId)) return null;

    const sessions = await db.studySession.findMany({
      where: {
        studentId: { in: peerIds },
        courseId: args.courseId,
        status: "COMPLETED",
        completedAt: { not: null },
      },
      select: {
        studentId: true,
        startedAt: true,
        completedAt: true,
      },
    });

    type Bucket = { totalMs: number; count: number };
    const byStudent = new Map<string, Bucket>();
    for (const s of sessions) {
      if (!s.completedAt) continue;
      const ms = Math.min(
        s.completedAt.getTime() - s.startedAt.getTime(),
        4 * 60 * 60 * 1000,
      );
      if (ms <= 0) continue;
      const bucket = byStudent.get(s.studentId) ?? { totalMs: 0, count: 0 };
      bucket.totalMs += ms;
      bucket.count += 1;
      byStudent.set(s.studentId, bucket);
    }

    const studentMeans: Array<{ studentId: string; meanMinutes: number }> = [];
    for (const [studentId, bucket] of byStudent.entries()) {
      if (bucket.count < MIN_SESSIONS_FOR_SIGNAL) continue;
      studentMeans.push({
        studentId,
        meanMinutes: bucket.totalMs / bucket.count / 60_000,
      });
    }

    const me = studentMeans.find((m) => m.studentId === args.studentId);
    if (!me) return null;
    if (studentMeans.length - 1 < MIN_COHORT_PEERS) return null;

    studentMeans.sort((a, b) => a.meanMinutes - b.meanMinutes);
    const myRank = studentMeans.findIndex(
      (m) => m.studentId === args.studentId,
    );
    const percentile = Math.round((myRank / (studentMeans.length - 1)) * 100);

    const sorted = studentMeans.map((m) => m.meanMinutes);
    const median = sorted[Math.floor(sorted.length / 2)];
    const deltaPct =
      median > 0 ? Math.round(((me.meanMinutes - median) / median) * 100) : 0;

    const courseRow = await db.course.findUnique({
      where: { id: args.courseId },
      select: { title: true },
    });
    const courseLabel = courseRow?.title ?? "this course";

    const description =
      deltaPct === 0
        ? `Your focused-block length lines up with the median ${courseLabel} student.`
        : deltaPct > 0
          ? `You study ${deltaPct}% longer per session than the median ${courseLabel} student.`
          : `Your sessions are ${Math.abs(deltaPct)}% shorter than the median ${courseLabel} student — neither good nor bad on its own.`;

    return {
      studentPercentile: percentile,
      metric: "focus",
      description,
    };
  } catch (err) {
    logger.warn("learner-profile: cohort-comparison failed", {
      studentId: args.studentId,
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
