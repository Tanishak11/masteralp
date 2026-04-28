import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { PathPlannerOutput } from "../definitions/path-planner";
import type { WorkingMemory } from "./state";

// ───────────────────────────────────────────────────────────────────────────
//  Phase 12 Pillar 3 — Phase-decision policy override seam.
//
//  PR-3a (this file) ships the seam + outcome logging only. The override
//  function always returns null on day one — production decisions still
//  flow from the Tactician unchanged. The point is to start ACCUMULATING
//  decision/outcome rows so the offline RL trainer (PR-3b) has a corpus
//  to learn from.
//
//  When PR-3b lands, this same function:
//    1. loads the active PhasePolicyVersion row (60s LRU)
//    2. reads the ONNX artifact (cached at process start)
//    3. runs inference on stateFingerprint
//    4. returns an override only when policy_confidence > tactician_confidence
//       + a calibrated margin (default 0.10)
//
//  Keeping the seam non-null-returning today means the runner contract is
//  stable across PR-3a/3b — we land the heavy schema + logging now,
//  swap the implementation later, no runner edit required.
// ───────────────────────────────────────────────────────────────────────────

export type StateFingerprint = {
  /// Recent accuracy (last 24h) in [0, 1], or null when no responses.
  recentAccuracy: number | null;
  consecutiveCorrect: number;
  consecutiveWrong: number;
  lastSessionAt: string | null;
  /// Last LearningEvent.type the Director ingested before this decision.
  lastEventType: string | null;
  /// Concept under decision (the Tactician's bestNextAction.conceptId).
  currentConceptId: string | null;
  /// Number of touched concepts in the working-memory rolling window.
  touchedConceptCount: number;
};

export function buildStateFingerprint(args: {
  workingMemory: WorkingMemory | null;
  tacticianOutput: PathPlannerOutput;
}): StateFingerprint {
  const wm = args.workingMemory;
  const sd = wm?.signalDigest ?? null;
  const concept = args.tacticianOutput.bestNextAction?.conceptId ?? null;
  return {
    recentAccuracy: sd?.recentAccuracy ?? null,
    consecutiveCorrect: sd?.consecutiveCorrect ?? 0,
    consecutiveWrong: sd?.consecutiveWrong ?? 0,
    lastSessionAt: sd?.lastSessionAt ?? null,
    lastEventType: null, // wired by tick.ts when the trigger carries an event
    currentConceptId: concept,
    touchedConceptCount: sd?.touchedConceptIds?.length ?? 0,
  };
}

export type PhasePolicyOverrideResult = {
  payload: PathPlannerOutput;
  policyVersion: number;
  reason: string;
};

/**
 * Consult the active PhasePolicyVersion (if any) and decide whether to
 * override the Tactician's chosen action. v1 always returns null — see
 * the file header for the PR-3b contract.
 */
export async function maybeApplyPhasePolicyOverride(args: {
  studentId: string;
  courseId: string;
  conceptId: string | null;
  stateFingerprint: StateFingerprint;
  tacticianOutput: PathPlannerOutput;
  tacticianConfidence: number | null;
}): Promise<PhasePolicyOverrideResult | null> {
  // PR-3a stub: no policy promoted yet, so nothing to override.
  // PR-3b implementation will:
  //   1. const active = await getActivePhasePolicy()
  //   2. const inference = await runOnnx(active.modelPath, stateFingerprint)
  //   3. if (inference.confidence > (tacticianConfidence ?? 0) + 0.10) return override
  //   4. else return null
  return null;
}

/**
 * Best-effort write of a PhaseDecisionOutcome row. Used by getDirectorPlan
 * after the Tactician resolves. Failures must NEVER break a plan refresh —
 * the row is only used for offline RL training + ops dashboards.
 */
export async function logPhaseDecisionOutcome(args: {
  studentId: string;
  courseId: string;
  conceptId: string | null;
  directorTickId: string | null;
  stateFingerprint: StateFingerprint;
  chosenPhase: string;
  tacticianConfidence: number | null;
  policyOverride: PhasePolicyOverrideResult | null;
}): Promise<void> {
  try {
    await db.phaseDecisionOutcome.create({
      data: {
        studentId: args.studentId,
        courseId: args.courseId,
        conceptId: args.conceptId ?? null,
        directorTickId: args.directorTickId ?? null,
        stateFingerprint: args.stateFingerprint as unknown as object,
        chosenPhase: args.chosenPhase,
        tacticianConfidence: args.tacticianConfidence,
        policyVersion: args.policyOverride?.policyVersion ?? null,
        policyOverrideApplied: args.policyOverride !== null,
      },
    });
  } catch (err) {
    logger.warn("logPhaseDecisionOutcome: insert failed", {
      studentId: args.studentId,
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
