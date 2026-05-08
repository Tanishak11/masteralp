import { logger } from "@/lib/logger";
import type { LearningEventType } from "@/generated/prisma/enums";
import { mutateDirectorState, getDirectorState } from "./state";
import { applySignalToWorkingMemory, evaluate } from "./triggers";
import { recordTickLog, invalidateDirectorPlan } from "./runner";

/**
 * Director tick — Phase 1.
 *
 * Called fire-and-forget from logEvent() after every LearningEvent. Decides
 * whether to incrementally update working memory (cheap path: a single DB
 * write, no LLM) or invalidate the plan so the next read forces a replan.
 *
 * In Phase 1 we don't synchronously call the council from inside a tick —
 * that would couple plan freshness to the request latency of unrelated
 * mutations. Instead we either:
 *
 *   - tick: update workingMemory.signalDigest with the new signal
 *   - replan: mark expiresAt = now() so the *next* /api/mastery-path/plan
 *     read regenerates
 *
 * Phase 2 (live in-session adaptation) layers a synchronous
 * `decideNextPhase` call on top of THREE_WRONG triggers; Phase 3 lets the
 * Director call the council asynchronously when the user isn't waiting.
 *
 * This function is intentionally simple and has no LLM dependencies, so
 * adding the hook to logEvent() is zero-risk for the production write
 * path.
 */
export async function directorTick(args: {
  studentId: string;
  /// May be null for student-global events; we only tick when we have a
  /// course context.
  courseId: string | null;
  eventId: string | null;
  eventType: LearningEventType;
  payload: Record<string, unknown> | null | undefined;
  at?: Date;
}): Promise<void> {
  const { studentId, courseId, eventId, eventType, payload } = args;
  if (!courseId) return; // Director state is per-course in Phase 1.

  const at = args.at ?? new Date();

  try {
    const current = await getDirectorState(studentId, courseId);
    const decision = evaluate({
      eventType,
      payload,
      workingMemory: current?.workingMemory ?? null,
    });

    if (decision.kind === "replan") {
      // Don't synchronously call the planner — just mark the row stale so
      // the next read regenerates. This keeps the event-write path cheap.
      await invalidateDirectorPlan(studentId, courseId);
      await recordTickLog({
        studentId,
        courseId,
        triggeredBy: decision.trigger,
        eventRef: eventId,
        trace: null,
        durationMs: 0,
      });
      return;
    }

    // Tick path: incremental working-memory update.
    if (!current) {
      // No state yet — first read will seed via runner. Skip the update;
      // the seed plan will pick up signals from scratch.
      return;
    }

    await mutateDirectorState({
      studentId,
      courseId,
      merge: ({ workingMemory }) => ({
        workingMemory: applySignalToWorkingMemory({
          workingMemory,
          eventType,
          payload,
          eventId,
          at,
        }),
      }),
    });
  } catch (err) {
    // Never throw — this is fire-and-forget downstream of logEvent. A tick
    // failure must not break the upstream write.
    logger.warn("directorTick: failed", {
      studentId,
      courseId,
      eventType,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
