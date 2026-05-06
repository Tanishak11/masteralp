import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "../council/dispatch";
import { tacticianAgent } from "../definitions/council";
import { type PathPlannerOutput } from "../definitions/path-planner";
import type { AgentTrace } from "../types";
import { getUpcomingClass, type UpcomingClass } from "@/lib/services/upcoming-class";
import {
  getDirectorState,
  seedDirectorState,
  updateDirectorState,
} from "./state";
import {
  buildStateFingerprint,
  logPhaseDecisionOutcome,
  maybeApplyPhasePolicyOverride,
} from "./phase-policy";

/**
 * Director runner — Phase 1 entry point.
 *
 * Public contract is back-compatible with the legacy `getPathPlan`:
 *
 *   {
 *     payload:     PathPlannerOutput,
 *     generatedAt: string,
 *     source:      "director-cached" | "director-fresh",
 *     trace?:      AgentTrace,
 *   }
 *
 * The shape matches `PathPlanResult` so the existing API route, RSC pages,
 * and JourneyPathClient need no changes during the cutover. Internally,
 * persistence moves from the request-scoped LRU + PathPlanCache to
 * DirectorState.
 *
 * In Phase 1 the planning brain is still the existing `pathPlannerAgent`.
 * Phase 3 swaps the call to a council dispatch; the runner contract here
 * doesn't change.
 *
 * Refresh policy:
 *   - First read for a (student, course): seed via fresh planner call.
 *   - Subsequent reads: return cached state unless `expiresAt` is past or
 *     `force` is set. (Event-driven invalidation is layered on by tick.ts.)
 *
 * Failure mode: if the planner throws and we have a prior plan, we keep
 * serving it (don't break the page). If we don't have one, we surface the
 * error so the caller can return 503 — matches existing behavior.
 */

export type DirectorPlanResult = {
  payload: PathPlannerOutput;
  generatedAt: string;
  source: "director-cached" | "director-fresh";
  trace?: AgentTrace;
  /** The next scheduled class meeting, when one exists. Always re-read on
   *  every call (including cache hits) because lesson schedules change
   *  daily — they're not part of the cached plan. */
  upcomingClass: UpcomingClass | null;
};

/**
 * Soft TTL for the Director state. Longer than the legacy 30 min because
 * incremental ticks keep the working memory fresh between full replans;
 * the TTL is just a backstop for "no events for a long time".
 */
const SOFT_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export async function getDirectorPlan(opts: {
  studentId: string;
  courseId: string;
  universityId?: string | null;
  force?: boolean;
}): Promise<DirectorPlanResult> {
  const { studentId, courseId, force } = opts;

  if (!force) {
    const cached = await getDirectorState(studentId, courseId);
    if (cached && (!cached.expiresAt || cached.expiresAt > new Date())) {
      // Always refresh upcomingClass — lessons drift daily; the cached
      // plan persisted them stale otherwise.
      const upcomingClass = await getUpcomingClass(courseId);
      return {
        payload: cached.currentPlan,
        generatedAt: cached.generatedAt.toISOString(),
        source: "director-cached",
        upcomingClass,
      };
    }
  }

  // Phase 3: fresh plan now goes through the council. The Tactician owns
  // the next-action call; future phases add Strategist (week horizon)
  // and merge outputs. The output schema is identical to the legacy
  // PathPlannerOutput so nothing downstream has to change.
  const [cachedSnapshot, upcomingClass] = await Promise.all([
    getDirectorState(studentId, courseId),
    getUpcomingClass(courseId),
  ]);
  const result = await councilCall({
    agent: tacticianAgent,
    ctx: {
      studentId,
      courseId,
      universityId: opts.universityId ?? null,
    },
    input: {
      studentId,
      courseId,
      lastEvent: null,
      signalDigest: cachedSnapshot
        ? {
            recentAccuracy: cachedSnapshot.workingMemory.signalDigest.recentAccuracy,
            consecutiveCorrect:
              cachedSnapshot.workingMemory.signalDigest.consecutiveCorrect,
            consecutiveWrong:
              cachedSnapshot.workingMemory.signalDigest.consecutiveWrong,
            lastSessionAt:
              cachedSnapshot.workingMemory.signalDigest.lastSessionAt,
          }
        : null,
      upcomingClass: upcomingClass
        ? {
            lessonId: upcomingClass.lessonId,
            title: upcomingClass.title,
            kind: upcomingClass.kind,
            whenLabel: upcomingClass.whenLabel,
            scheduledAtIso: upcomingClass.scheduledAt.toISOString(),
            topicNames: upcomingClass.topicNames,
            conceptIds: upcomingClass.conceptIds,
            estimatedPrepMinutes: upcomingClass.estimatedPrepMinutes,
          }
        : null,
    },
  });

  // Phase 12c — phase-decision policy override seam. v1 always returns
  // null; PR-3b swaps in ONNX inference behind the same contract so this
  // runner doesn't change again. The Tactician's output is the floor;
  // override only fires when the policy is more confident.
  const tacticianOutput = result.output;
  const tacticianConfidence =
    typeof tacticianOutput.bestNextAction?.why?.evidence?.confidencePct === "number"
      ? tacticianOutput.bestNextAction.why.evidence.confidencePct / 100
      : null;
  const decisionConceptId = tacticianOutput.bestNextAction?.conceptId ?? null;
  const stateFingerprint = buildStateFingerprint({
    workingMemory: cachedSnapshot?.workingMemory ?? null,
    tacticianOutput,
  });
  const policyOverride = await maybeApplyPhasePolicyOverride({
    studentId,
    courseId,
    conceptId: decisionConceptId,
    stateFingerprint,
    tacticianOutput,
    tacticianConfidence,
  });
  const payload: PathPlannerOutput = policyOverride?.payload ?? tacticianOutput;

  // Fire-and-forget log for the offline RL training corpus. NEVER block a
  // plan refresh on this write — the row is observability + future training,
  // not a user-facing path.
  void logPhaseDecisionOutcome({
    studentId,
    courseId,
    conceptId: decisionConceptId,
    directorTickId: null,
    stateFingerprint,
    chosenPhase: tacticianOutput.bestNextAction?.kind ?? "unknown",
    tacticianConfidence,
    policyOverride,
  });

  const generatedAt = new Date();
  const expiresAt = new Date(generatedAt.getTime() + SOFT_TTL_MS);

  // Upsert: seed if absent, otherwise optimistic-lock update.
  // Re-use `cachedSnapshot` taken before the council call so we don't
  // do a second read just to discover whether to seed or update.
  if (!cachedSnapshot) {
    await seedDirectorState({
      studentId,
      courseId,
      initialPlan: payload,
      expiresAt,
    });
  } else {
    const ok = await updateDirectorState({
      studentId,
      courseId,
      expectedVersion: cachedSnapshot.version,
      workingMemory: { ...cachedSnapshot.workingMemory, status: "READY" },
      currentPlan: payload,
      expiresAt,
    });
    if (!ok) {
      // Lost a race; the new plan from the winning writer is fine.
      logger.info("Director: lost optimistic-lock race on refresh, using winner's plan", {
        studentId,
        courseId,
      });
    }
  }

  // Persist the agent trace to the tick log so /ops can replay reasoning.
  await recordTickLog({
    studentId,
    courseId,
    triggeredBy: cachedSnapshot ? "MANUAL_PULL" : "COLD_START",
    eventRef: null,
    trace: result.trace,
    durationMs: durationFromTrace(result.trace),
    agentsCalled: [result.agentId],
  });

  return {
    payload,
    generatedAt: generatedAt.toISOString(),
    source: "director-fresh",
    trace: result.trace,
    upcomingClass,
  };
}

/**
 * Mark the Director state stale (the next read will refresh). Cheap; called
 * from places that previously called invalidatePathPlanCache.
 */
export async function invalidateDirectorPlan(
  studentId: string,
  courseId: string,
): Promise<void> {
  try {
    await db.directorState.updateMany({
      where: { studentId, courseId },
      data: { expiresAt: new Date() },
    });
  } catch (err) {
    logger.warn("invalidateDirectorPlan: update failed", {
      studentId,
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Background warm-up: kick a fresh plan generation so the next visit to
 * Today never cold-starts. Fire-and-forget. Replaces warmPathPlanCache.
 */
export function warmDirectorPlan(
  studentId: string,
  courseId: string,
  universityId?: string | null,
): void {
  void getDirectorPlan({
    studentId,
    courseId,
    universityId,
    force: true,
  }).catch((err) => {
    logger.warn("warmDirectorPlan: planner failed", {
      studentId,
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  });
}

// ---------------------------------------------------------------------------
// Helpers (private)
// ---------------------------------------------------------------------------

function durationFromTrace(trace: AgentTrace): number {
  const start = Date.parse(trace.startedAt);
  const end = Date.parse(trace.completedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  return Math.max(0, end - start);
}

/**
 * Append a row to director_ticks. Best-effort — a logging failure must
 * never break a plan refresh.
 *
 * Exported so tick.ts can use it for incremental updates too.
 */
export async function recordTickLog(args: {
  studentId: string;
  courseId: string;
  triggeredBy: import("@/generated/prisma/enums").DirectorTriggerType;
  eventRef: string | null;
  trace: AgentTrace | AgentTrace[] | null;
  durationMs: number;
  agentsCalled?: string[];
  costUsd?: number;
}): Promise<void> {
  const traceArr = Array.isArray(args.trace)
    ? args.trace
    : args.trace
      ? [args.trace]
      : [];
  try {
    await db.directorTick.create({
      data: {
        studentId: args.studentId,
        courseId: args.courseId,
        triggeredBy: args.triggeredBy,
        eventRef: args.eventRef ?? undefined,
        agentsCalled:
          args.agentsCalled ?? traceArr.map((t) => t.agentId).filter(Boolean),
        trace: traceArr as unknown as object,
        durationMs: args.durationMs,
        costUsd: (args.costUsd ?? 0) as unknown as number,
      },
    });
  } catch (err) {
    logger.warn("recordTickLog: insert failed", {
      studentId: args.studentId,
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
