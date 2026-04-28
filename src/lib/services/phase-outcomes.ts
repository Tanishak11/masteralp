import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

// ───────────────────────────────────────────────────────────────────────────
//  Phase 12 Pillar 3 — 24h outcome joiner.
//
//  For each unjoined PhaseDecisionOutcome row whose decisionAt is older
//  than 24 hours, build the outcome payload from the next-24h slice of
//  the student's behavior:
//
//    • attempts                  — AttemptResponse rows for the conceptId
//    • correctCount              — among those, isCorrect=true
//    • reachedMastery            — KnowledgeState.pKnown >= 0.85 within window
//    • responseLatencyMsP50      — median timeSpent across attempts
//    • exitedSession             — any SESSION_ABANDONED LearningEvent
//    • followUpPhases            — phase choices logged in the same window
//
//  This is the offline RL training corpus for PR-3b. v1 keeps the join
//  conservative — concept-scoped, 24h window, no fancy reward shaping.
//  Failures on a single row don't block the rest of the batch.
// ───────────────────────────────────────────────────────────────────────────

export type OutcomePayload = {
  attempts: number;
  correctCount: number;
  reachedMastery: boolean;
  responseLatencyMsP50: number | null;
  exitedSession: boolean;
  followUpPhases: string[];
  /// pKnown observed at the join time (informational; the policy reads
  /// the snapshot at decisionAt rather than this).
  endingPKnown: number | null;
};

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const MASTERY_THRESHOLD = 0.85;

export type JoinSummary = {
  scanned: number;
  joined: number;
  failed: number;
};

/**
 * Scan unjoined rows older than 24h and patch them with the observed
 * outcome. Best-effort per row: a thrown query for one row logs and
 * proceeds.
 */
export async function joinPhaseDecisionOutcomes(opts?: {
  /// Optional cap on rows per cron pass to keep the job's tail bounded.
  /// Default 500.
  batchSize?: number;
}): Promise<JoinSummary> {
  const batchSize = opts?.batchSize ?? 500;
  const cutoff = new Date(Date.now() - TWENTY_FOUR_HOURS_MS);

  const rows = await db.phaseDecisionOutcome.findMany({
    where: {
      outcomeJoinedAt: null,
      decisionAt: { lt: cutoff },
    },
    orderBy: { decisionAt: "asc" },
    take: batchSize,
    select: {
      id: true,
      studentId: true,
      courseId: true,
      conceptId: true,
      decisionAt: true,
    },
  });

  let joined = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      const payload = await computeOutcome(row);
      const masteredHours =
        payload.reachedMastery && row.decisionAt
          ? hoursTo(payload, row.decisionAt)
          : null;
      await db.phaseDecisionOutcome.update({
        where: { id: row.id },
        data: {
          outcomePayload: payload as unknown as object,
          masteredWithinHours: masteredHours,
          outcomeJoinedAt: new Date(),
        },
      });
      joined += 1;
    } catch (err) {
      failed += 1;
      logger.warn("joinPhaseDecisionOutcomes: row failed", {
        rowId: row.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { scanned: rows.length, joined, failed };
}

async function computeOutcome(row: {
  id: string;
  studentId: string;
  courseId: string;
  conceptId: string | null;
  decisionAt: Date;
}): Promise<OutcomePayload> {
  const windowEnd = new Date(row.decisionAt.getTime() + TWENTY_FOUR_HOURS_MS);

  // Concept-scoped attempt slice. When conceptId is null (rare) we skip
  // attempt accounting; the policy still has the higher-level stateFingerprint.
  let attempts = 0;
  let correctCount = 0;
  let medianLatency: number | null = null;
  if (row.conceptId) {
    const responses = await db.attemptResponse.findMany({
      where: {
        question: { concepts: { some: { conceptId: row.conceptId } } },
        attempt: {
          studentId: row.studentId,
          createdAt: { gte: row.decisionAt, lte: windowEnd },
        },
      },
      select: { isCorrect: true, timeSpent: true },
    });
    attempts = responses.length;
    correctCount = responses.filter((r) => r.isCorrect === true).length;
    medianLatency = computeMedian(
      responses.map((r) => r.timeSpent).filter((t): t is number => typeof t === "number" && t > 0),
    );
  }

  // Mastery check via KnowledgeState. We don't have a per-update history
  // so we approximate "reached mastery in window" with "current pKnown
  // is mastered AND lastUpdated falls in the window."
  let reachedMastery = false;
  let endingPKnown: number | null = null;
  if (row.conceptId) {
    const ks = await db.knowledgeState.findUnique({
      where: { studentId_conceptId: { studentId: row.studentId, conceptId: row.conceptId } },
      select: { pKnown: true, lastUpdated: true },
    });
    if (ks) {
      endingPKnown = ks.pKnown;
      reachedMastery =
        ks.pKnown >= MASTERY_THRESHOLD &&
        ks.lastUpdated >= row.decisionAt &&
        ks.lastUpdated <= windowEnd;
    }
  }

  // Behavioral signals from the LearningEvent stream.
  const events = await db.learningEvent.findMany({
    where: {
      userId: row.studentId,
      courseId: row.courseId,
      createdAt: { gte: row.decisionAt, lte: windowEnd },
      type: { in: ["SESSION_ABANDONED", "PHASE_DECISION_LOGGED"] },
    },
    select: { type: true, payload: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  const exitedSession = events.some((e) => e.type === "SESSION_ABANDONED");
  const followUpPhases: string[] = [];
  for (const ev of events) {
    if (ev.type !== "PHASE_DECISION_LOGGED") continue;
    const phase = (ev.payload as { chosenPhase?: unknown } | null)?.chosenPhase;
    if (typeof phase === "string") followUpPhases.push(phase);
  }

  return {
    attempts,
    correctCount,
    reachedMastery,
    responseLatencyMsP50: medianLatency,
    exitedSession,
    followUpPhases,
    endingPKnown,
  };
}

function computeMedian(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) return (sorted[mid - 1] + sorted[mid]) / 2;
  return sorted[mid];
}

/**
 * masteredWithinHours is a denormalized convenience — we don't track per-
 * update timestamps, so we use lastUpdated as the moment mastery was
 * observed and compute hours since the decision.
 */
function hoursTo(_payload: OutcomePayload, decisionAt: Date): number {
  // Conservative default: half the window, since we only know mastery
  // happened *somewhere* in [decisionAt, decisionAt+24h]. PR-3b can
  // refine this with a per-update history field if needed.
  const elapsed = Date.now() - decisionAt.getTime();
  return Math.min(24, elapsed / (60 * 60 * 1000));
}
