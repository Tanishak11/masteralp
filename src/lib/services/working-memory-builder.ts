/**
 * Working memory builder — assembles the rich, 10-layer signal snapshot
 * the Tactician + Strategist + Coach reason over (plan §7.5.3).
 *
 * The current Director runner feeds Tactician a thin SignalDigest
 * (recentAccuracy + streaks + lastSessionAt + touchedConceptIds). That
 * is enough for byte-equivalent legacy output but undersells what the
 * codebase already knows about the student.
 *
 * This builder reads from existing tables (BKT/KnowledgeState,
 * AgentMemory, StudentStreak, SyllabusKeyDate, SessionQuestion,
 * AttemptResponse) and from the new Path 100× tables when they exist
 * (StudentFocusEvent, MaterialEngagementEvent, CohortResponseTimeStats).
 * Every layer degrades gracefully — if a signal isn't available, the
 * field is null/empty and downstream consumers know to skip it.
 *
 * Pure read path. No agent calls, no writes. Safe to call before any
 * Tactician invocation. Designed to be cached on DirectorState.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { bulkReadForCourse } from "@/lib/services/knowledge-state";
import { getDirectorState } from "@/lib/agents/director/state";

// ─── Types ───────────────────────────────────────────────────────

/**
 * Per-concept mastery trajectory classification.
 *
 * - `improving` — last 5 attempts show a positive pKnown delta
 * - `plateau`  — delta within ±0.05
 * - `declining` — pKnown decreased by > 0.05
 * - `unknown` — fewer than 3 attempts to classify
 */
export type ConceptTrajectory = {
  currentMastery: number; // 0–1
  trend: "improving" | "plateau" | "declining" | "unknown";
  confidence: number; // 0–1, BKT 1 - variance proxy
  responseCount: number;
  lastAssessedAt: string | null;
};

export type WorkingMemoryDigest = {
  /// Existing SignalDigest fields (the legacy hot-path rollup). Carried
  /// through verbatim so legacy callers still work.
  recentAccuracy: number | null; // 0–1
  recentResponseCount: number;
  consecutiveCorrect: number;
  consecutiveWrong: number;
  lastSessionAt: string | null; // ISO
  lastAnswerAt: string | null;
  touchedConceptIds: string[];

  /// Layer 1 — last 5 sessions' phase outcomes (e.g., last block reached,
  /// rescue triggered, mastery passed). Empty when the student is brand new.
  recentSessions: RecentSessionSummary[];

  /// Layer 2 — per-concept mastery trajectory keyed by conceptId.
  conceptTrajectories: Record<string, ConceptTrajectory>;

  /// Layer 3 — recent Diagnostician misconception detections, last 7d,
  /// sorted highest confidence first, capped to 5.
  recentMisconceptions: MisconceptionInsight[];

  /// Layer 4 — Coach's previous tone + density hint (pulled from prior tick).
  coachLastTone: string | null;
  coachLastDensityHint: string | null;

  /// Layer 5 — Strategist's next exam (if any in the next 30 days).
  nextExam: NextExamInsight | null;

  /// Layer 6 — Class Strategist cohort signal (opt-in, may be null).
  cohortSignal: CohortInsight | null;

  /// Layer 7 — material engagement history per concept (engagement events
  /// in the last 14 days). Empty until P14 wires the beacon.
  linkedMaterials: Record<string, MaterialEngagementInsight[]>;

  /// Layer 8 — confidence-vs-accuracy delta (signed, +ve = overconfident).
  /// Computed from AttemptResponse over rolling 30-day window.
  calibrationDelta: number | null;

  /// Layer 9 — time-of-day pattern. The mode hour the student tends to
  /// study, based on StudySession.startedAt aggregates.
  bestHourOfDayUTC: number | null;
  bestDayOfWeek: number | null; // 0 = Sunday … 6 = Saturday

  /// Layer 10 — focus / fatigue / speed signals. Empty until P14 ships
  /// the new tools (`get_focus_signal`, `get_fatigue_score`,
  /// `get_speed_percentile`).
  focusScore: number | null; // 0–1
  fatigueLevel: "fresh" | "moderate" | "high" | null;
  speedPercentile: number | null; // 0–100
};

export type RecentSessionSummary = {
  sessionId: string;
  startedAt: string;
  durationMinutes: number | null;
  reachedReflection: boolean;
  rescueTriggered: boolean;
  topicName: string;
};

export type MisconceptionInsight = {
  /// Truncated to ~120 chars for drawer rendering.
  shortText: string;
  conceptId: string | null;
  confidence: number;
  detectedAt: string;
};

export type NextExamInsight = {
  title: string;
  isoDate: string;
  daysUntil: number;
  /// 0–1, derived from syllabus weight when present.
  weight?: number;
};

export type CohortInsight = {
  headline: string;
  source: string;
};

export type MaterialEngagementInsight = {
  materialId: string;
  title: string;
  kindLabel: string; // "lecture" | "notes" | …
  totalDwellSeconds: number;
  highlighted: boolean;
  confused: boolean;
};

// ─── Builder ─────────────────────────────────────────────────────

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Build the rich working-memory digest. All queries run in parallel so
 * the worst-case latency is bounded by the slowest single read.
 *
 * If a layer's source is missing or errors, that layer degrades to its
 * null/empty default and the build still succeeds. Errors are logged
 * (warn) but never thrown — Tactician must always have *something*
 * to reason over.
 */
export async function buildWorkingMemoryDigest(args: {
  studentId: string;
  courseId: string;
}): Promise<WorkingMemoryDigest> {
  const { studentId, courseId } = args;

  const [
    legacyDigest,
    recentSessions,
    conceptTrajectories,
    recentMisconceptions,
    coachHints,
    nextExam,
    materialEngagement,
    calibrationDelta,
    timeOfDayPattern,
  ] = await Promise.all([
    safeMine("legacy-digest", () => mineLegacyDigest(studentId, courseId)),
    safeMine("recent-sessions", () => mineRecentSessions(studentId, courseId)),
    safeMine("trajectories", () => mineConceptTrajectories(studentId, courseId)),
    safeMine("misconceptions", () => mineRecentMisconceptions(studentId, courseId)),
    safeMine("coach-hints", () => mineCoachHints(studentId, courseId)),
    safeMine("next-exam", () => mineNextExam(courseId)),
    safeMine("material-engagement", () => mineMaterialEngagement(studentId)),
    safeMine("calibration", () => mineCalibrationDelta(studentId, courseId)),
    safeMine("time-of-day", () => mineTimeOfDayPattern(studentId, courseId)),
  ]);

  const baseDigest: WorkingMemoryDigest = {
    // Layer 0 (carried) — legacy SignalDigest fields.
    recentAccuracy: legacyDigest?.recentAccuracy ?? null,
    recentResponseCount: legacyDigest?.recentResponseCount ?? 0,
    consecutiveCorrect: legacyDigest?.consecutiveCorrect ?? 0,
    consecutiveWrong: legacyDigest?.consecutiveWrong ?? 0,
    lastSessionAt: legacyDigest?.lastSessionAt ?? null,
    lastAnswerAt: legacyDigest?.lastAnswerAt ?? null,
    touchedConceptIds: legacyDigest?.touchedConceptIds ?? [],

    // Layer 1
    recentSessions: recentSessions ?? [],
    // Layer 2
    conceptTrajectories: conceptTrajectories ?? {},
    // Layer 3
    recentMisconceptions: recentMisconceptions ?? [],
    // Layer 4
    coachLastTone: coachHints?.tone ?? null,
    coachLastDensityHint: coachHints?.densityHint ?? null,
    // Layer 5
    nextExam: nextExam ?? null,
    // Layer 6 — cohort signal: deferred until Class Strategist surface lands.
    cohortSignal: null,
    // Layer 7
    linkedMaterials: materialEngagement ?? {},
    // Layer 8
    calibrationDelta: calibrationDelta ?? null,
    // Layer 9
    bestHourOfDayUTC: timeOfDayPattern?.bestHourOfDayUTC ?? null,
    bestDayOfWeek: timeOfDayPattern?.bestDayOfWeek ?? null,
    // Layer 10 — focus/fatigue/speed: deferred until P14 ships new tools.
    focusScore: null,
    fatigueLevel: null,
    speedPercentile: null,
  };

  return baseDigest;
}

async function safeMine<T>(
  layerName: string,
  fn: () => Promise<T>,
): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    logger.warn("working-memory-builder: layer failed; degrading to null", {
      layer: layerName,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

// ─── Layer miners ────────────────────────────────────────────────

async function mineLegacyDigest(studentId: string, courseId: string) {
  const ds = await getDirectorState(studentId, courseId);
  if (!ds) return null;
  return {
    recentAccuracy: ds.workingMemory.signalDigest.recentAccuracy,
    recentResponseCount: ds.workingMemory.signalDigest.recentResponseCount,
    consecutiveCorrect: ds.workingMemory.signalDigest.consecutiveCorrect,
    consecutiveWrong: ds.workingMemory.signalDigest.consecutiveWrong,
    lastSessionAt: ds.workingMemory.signalDigest.lastSessionAt,
    lastAnswerAt: ds.workingMemory.signalDigest.lastAnswerAt,
    touchedConceptIds: ds.workingMemory.signalDigest.touchedConceptIds,
  };
}

async function mineRecentSessions(
  studentId: string,
  courseId: string,
): Promise<RecentSessionSummary[]> {
  const sessions = await db.studySession.findMany({
    where: { studentId, courseId },
    orderBy: { startedAt: "desc" },
    take: 5,
    select: {
      id: true,
      startedAt: true,
      completedAt: true,
      currentPhase: true,
      rescueContent: true,
      topicName: true,
    },
  });
  return sessions.map((s) => {
    const durationMinutes =
      s.completedAt && s.startedAt
        ? Math.round((s.completedAt.getTime() - s.startedAt.getTime()) / 60_000)
        : null;
    return {
      sessionId: s.id,
      startedAt: s.startedAt.toISOString(),
      durationMinutes,
      reachedReflection: s.currentPhase === "REFLECTION",
      rescueTriggered: !!s.rescueContent,
      topicName: s.topicName,
    };
  });
}

async function mineConceptTrajectories(
  studentId: string,
  courseId: string,
): Promise<Record<string, ConceptTrajectory>> {
  const states = await bulkReadForCourse(studentId, courseId);
  const out: Record<string, ConceptTrajectory> = {};
  for (const s of states) {
    out[s.conceptId] = {
      currentMastery: s.pKnown,
      trend: classifyTrendFromPosterior(s.pKnown, s.responseCount),
      confidence: 1 - Math.min(0.5, s.variance), // higher variance ⇒ lower confidence
      responseCount: s.responseCount,
      lastAssessedAt: s.lastUpdated.toISOString(),
    };
  }
  return out;
}

/**
 * Lightweight trend classifier — until we add a real history-based
 * trajectory tracker (it would need `KnowledgeState.history` rows or
 * the recent BKT trace from `get_knowledge_state` tool), we proxy:
 * - high mastery + high response count → improving (cleared the bar)
 * - low mastery + many attempts → declining (the misconception lives)
 * - few attempts → unknown
 * - everything else → plateau.
 *
 * Replace with a real per-step delta computation in P14 when we plumb
 * the historic BKT trace through this builder.
 */
function classifyTrendFromPosterior(
  pKnown: number,
  n: number,
): ConceptTrajectory["trend"] {
  if (n < 3) return "unknown";
  if (pKnown >= 0.75) return "improving";
  if (pKnown < 0.4 && n >= 6) return "declining";
  return "plateau";
}

async function mineRecentMisconceptions(
  studentId: string,
  courseId: string,
): Promise<MisconceptionInsight[]> {
  const sevenDaysAgo = new Date(Date.now() - 7 * MS_PER_DAY);
  const memos = await db.agentMemory.findMany({
    where: {
      studentId,
      OR: [{ courseId }, { courseId: null }],
      type: "MISCONCEPTION",
      deletedAt: null,
      updatedAt: { gte: sevenDaysAgo },
    },
    orderBy: [{ confidence: "desc" }, { updatedAt: "desc" }],
    take: 5,
    select: {
      content: true,
      confidence: true,
      updatedAt: true,
      // conceptId is not on the memory row directly — it lives in
      // evidenceEventIds when the writer is the in-session diagnostician.
      // For now we leave it null and rely on the linked-material miner
      // to surface the concept context downstream.
    },
  });
  return memos.map((m) => ({
    shortText: truncate(m.content, 120),
    conceptId: null,
    confidence: m.confidence,
    detectedAt: m.updatedAt.toISOString(),
  }));
}

async function mineCoachHints(
  studentId: string,
  courseId: string,
): Promise<{ tone: string | null; densityHint: string | null } | null> {
  // Read the most recent DirectorTick for this student/course; it carries
  // the agent traces from the last replan. Coach's tone/densityHint live
  // inside its output JSON.
  const recentTick = await db.directorTick.findFirst({
    where: { studentId, courseId },
    orderBy: { createdAt: "desc" },
    select: { trace: true },
  });
  if (!recentTick) return null;

  // The trace shape is { agents: [{ agentId, output, ... }] } — defensive
  // parsing because schemas evolve.
  try {
    const trace = recentTick.trace as unknown as {
      agents?: { agentId: string; output?: { tone?: string; densityHint?: string } }[];
    };
    const coachTrace = trace.agents?.find((a) => a.agentId === "coach");
    if (!coachTrace?.output) return null;
    return {
      tone: coachTrace.output.tone ?? null,
      densityHint: coachTrace.output.densityHint ?? null,
    };
  } catch {
    return null;
  }
}

async function mineNextExam(courseId: string): Promise<NextExamInsight | null> {
  const now = new Date();
  const horizon = new Date(now.getTime() + 30 * MS_PER_DAY);

  const exam = await db.syllabusKeyDate.findFirst({
    where: {
      // Treat MIDTERM / FINAL as exams as well, so the runway lights
      // up for any of the three.
      type: { in: ["EXAM", "MIDTERM", "FINAL"] },
      date: { gte: now, lte: horizon },
      syllabus: { courseId },
    },
    orderBy: { date: "asc" },
    select: { id: true, title: true, date: true, gradeWeight: true },
  });
  if (!exam) return null;

  const daysUntil = Math.max(
    0,
    Math.ceil((exam.date.getTime() - now.getTime()) / MS_PER_DAY),
  );

  return {
    title: exam.title,
    isoDate: exam.date.toISOString(),
    daysUntil,
    weight: exam.gradeWeight ?? undefined,
  };
}

async function mineMaterialEngagement(
  studentId: string,
): Promise<Record<string, MaterialEngagementInsight[]>> {
  // Reads from the new MaterialEngagementEvent table (P0 schema add).
  // Until P14 wires the client beacon, this returns {} for every student.
  // Defensive: fall through silently if the table is absent.
  const fourteenDaysAgo = new Date(Date.now() - 14 * MS_PER_DAY);
  let events;
  try {
    events = await db.materialEngagementEvent.findMany({
      where: { studentId, occurredAt: { gte: fourteenDaysAgo } },
      include: { material: { select: { id: true, title: true, materialType: true } } },
      take: 200,
    });
  } catch {
    return {};
  }

  // Group by material id. (Concept linkage is not yet on the schema —
  // we store at the material level and the consumer can join via
  // MaterialConceptEntry if it needs a per-concept rollup.)
  const out: Record<string, MaterialEngagementInsight[]> = {};
  const byMaterial = new Map<string, typeof events>();
  for (const e of events) {
    const arr = byMaterial.get(e.materialId) ?? [];
    arr.push(e);
    byMaterial.set(e.materialId, arr);
  }
  for (const [materialId, entries] of byMaterial.entries()) {
    const first = entries[0];
    if (!first) continue;
    const totalDwellSeconds =
      entries.reduce((acc, e) => acc + (e.dwellMs ?? 0), 0) / 1000;
    const insight: MaterialEngagementInsight = {
      materialId,
      title: first.material.title,
      kindLabel: first.material.materialType.toLowerCase(),
      totalDwellSeconds: Math.round(totalDwellSeconds),
      highlighted: entries.some((e) => e.eventType === "HIGHLIGHTED"),
      confused: entries.some((e) => e.eventType === "CONFUSED"),
    };
    // Until per-concept linkage lands, key by the materialId itself.
    out[materialId] = [insight];
  }
  return out;
}

async function mineCalibrationDelta(
  studentId: string,
  courseId: string,
): Promise<number | null> {
  // confidence-vs-accuracy delta over rolling 30 days. Positive = student
  // is overconfident on average; negative = underconfident.
  //
  // We read from `SessionQuestion` (mastery-path v2) instead of the legacy
  // `AttemptResponse` because: (a) v2 stores confidence as Int 1–5 (no
  // enum mapping needed), (b) it carries `answeredAt` for time-bounding,
  // and (c) every new Path session writes here.
  const thirtyDaysAgo = new Date(Date.now() - 30 * MS_PER_DAY);
  const responses = await db.sessionQuestion.findMany({
    where: {
      session: { studentId, courseId },
      answeredAt: { gte: thirtyDaysAgo },
      confidenceAfter: { not: null },
      isCorrect: { not: null },
    },
    select: { confidenceAfter: true, isCorrect: true },
    take: 200,
    orderBy: { answeredAt: "desc" },
  });
  if (responses.length < 5) return null;
  let confSum = 0;
  let accSum = 0;
  let counted = 0;
  for (const r of responses) {
    if (r.confidenceAfter == null || r.isCorrect == null) continue;
    confSum += r.confidenceAfter;
    accSum += r.isCorrect ? 1 : 0;
    counted += 1;
  }
  if (counted < 5) return null;
  const avgConf = confSum / counted;
  const avgAcc = accSum / counted;
  // Confidence scale is 1–5; normalize to 0–1 by dividing by 5.
  return avgConf / 5 - avgAcc;
}

async function mineTimeOfDayPattern(
  studentId: string,
  courseId: string,
): Promise<{ bestHourOfDayUTC: number | null; bestDayOfWeek: number | null }> {
  const sessions = await db.studySession.findMany({
    where: { studentId, courseId, status: "COMPLETED" },
    orderBy: { startedAt: "desc" },
    take: 60,
    select: { startedAt: true },
  });
  if (sessions.length < 5) return { bestHourOfDayUTC: null, bestDayOfWeek: null };
  const hourBuckets = new Array<number>(24).fill(0);
  const dayBuckets = new Array<number>(7).fill(0);
  for (const s of sessions) {
    hourBuckets[s.startedAt.getUTCHours()]! += 1;
    dayBuckets[s.startedAt.getUTCDay()]! += 1;
  }
  return {
    bestHourOfDayUTC: argMax(hourBuckets),
    bestDayOfWeek: argMax(dayBuckets),
  };
}

function argMax(arr: number[]): number | null {
  let best = -1;
  let bestIdx: number | null = null;
  for (let i = 0; i < arr.length; i += 1) {
    if (arr[i]! > best) {
      best = arr[i]!;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1).trimEnd() + "…";
}
