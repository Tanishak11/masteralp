import type { LearningEventType } from "@/generated/prisma/enums";
import type { DirectorTriggerType } from "@/generated/prisma/enums";
import type { WorkingMemory } from "./state";

/**
 * Replanning trigger evaluators.
 *
 * Pure functions — they look at an incoming LearningEvent and the current
 * working memory and decide whether the Director should call the council
 * (REPLANNING tier) or just incrementally update its working memory
 * (TICKING tier). See plan §3.2 for the full catalog.
 *
 * The cost difference between the two paths is roughly 100×: incremental
 * updates cost a DB write; replans cost an LLM round-trip per agent in the
 * council. Getting this evaluator right is what keeps the Director cheap.
 */

export type TriggerDecision =
  | { kind: "tick"; reason: string }
  | { kind: "replan"; trigger: DirectorTriggerType; reason: string };

const REPLAN_ON_EVENT: Partial<
  Record<LearningEventType, { trigger: DirectorTriggerType; reason: string }>
> = {
  SESSION_COMPLETED: {
    trigger: "PHASE_COMPLETE",
    reason: "session completed; recompute next action",
  },
  MISSION_COMPLETED: {
    trigger: "PHASE_COMPLETE",
    reason: "mission completed; recompute next action",
  },
  // MASTERY_UPDATED is fine-grained; we replan only when the level transitions
  // (handled in evaluate() below).
  // NEW_MEMORY trigger fires through markDirectorStateStale on the writer side.
};

/**
 * Decide whether an event warrants a full replan or an incremental tick.
 * The decision is purely a function of the event type, optional payload
 * fields, and the current working memory. No DB lookups here — the caller
 * may add additional context-dependent triggers.
 */
export function evaluate(args: {
  eventType: LearningEventType;
  payload: Record<string, unknown> | null | undefined;
  workingMemory: WorkingMemory | null;
}): TriggerDecision {
  const { eventType, payload, workingMemory } = args;

  // Cold start: no working memory yet → first event triggers a seed replan.
  if (!workingMemory) {
    return {
      kind: "replan",
      trigger: "COLD_START",
      reason: "no Director state yet for this (student, course)",
    };
  }

  // Direct mapping for terminal session/mission events.
  const direct = REPLAN_ON_EVENT[eventType];
  if (direct) {
    return { kind: "replan", trigger: direct.trigger, reason: direct.reason };
  }

  // Mastery-level transitions warrant a replan — but only when the level
  // bracket actually changes, not on every score tick. The payload of a
  // MASTERY_UPDATED event includes the prior and new levels.
  if (eventType === "MASTERY_UPDATED" && payload) {
    const prev = typeof payload.prevLevel === "string" ? payload.prevLevel : null;
    const next = typeof payload.nextLevel === "string" ? payload.nextLevel : null;
    if (prev && next && prev !== next) {
      return {
        kind: "replan",
        trigger: "MASTERY_TRANSITION",
        reason: `mastery level ${prev} → ${next}`,
      };
    }
  }

  // Three-consecutive-wrong: after a RESPONSE_ANSWERED that pushes the
  // streak to 3+, we want an in-session replan. The session loop will then
  // call the Diagnostician.
  if (eventType === "RESPONSE_ANSWERED" && payload) {
    const isCorrect =
      typeof payload.isCorrect === "boolean" ? payload.isCorrect : null;
    if (isCorrect === false) {
      const wouldBe = workingMemory.signalDigest.consecutiveWrong + 1;
      if (wouldBe >= 3) {
        return {
          kind: "replan",
          trigger: "THREE_WRONG",
          reason: `${wouldBe} consecutive wrong; consider rescue or branch`,
        };
      }
    }
  }

  // Default: lightweight tick — just update working memory.
  return { kind: "tick", reason: "incremental signal update" };
}

/**
 * Apply an incremental update to the working memory's signal digest. Pure
 * — caller persists the result via mutateDirectorState.
 *
 * Capped sets keep the JSON small; the digest is intentionally a rollup
 * not a log.
 */
export function applySignalToWorkingMemory(args: {
  workingMemory: WorkingMemory;
  eventType: LearningEventType;
  payload: Record<string, unknown> | null | undefined;
  eventId: string | null;
  at: Date;
}): WorkingMemory {
  const { workingMemory, eventType, payload, eventId, at } = args;

  // Idempotency: if we've already ingested this event, return as-is.
  if (eventId && workingMemory.ingestedEventIds.includes(eventId)) {
    return workingMemory;
  }

  const nextDigest = { ...workingMemory.signalDigest };
  const nextWm: WorkingMemory = {
    ...workingMemory,
    signalDigest: nextDigest,
    ingestedEventIds: eventId
      ? [...workingMemory.ingestedEventIds, eventId].slice(-64)
      : workingMemory.ingestedEventIds,
  };

  if (eventType === "RESPONSE_ANSWERED" && payload) {
    nextDigest.recentResponseCount += 1;
    nextDigest.lastAnswerAt = at.toISOString();
    const isCorrect =
      typeof payload.isCorrect === "boolean" ? payload.isCorrect : null;
    if (isCorrect === true) {
      nextDigest.consecutiveCorrect += 1;
      nextDigest.consecutiveWrong = 0;
    } else if (isCorrect === false) {
      nextDigest.consecutiveWrong += 1;
      nextDigest.consecutiveCorrect = 0;
    }
    // Rolling-window accuracy: weight recent responses more heavily.
    const rollingN = Math.min(20, nextDigest.recentResponseCount);
    if (rollingN > 0 && isCorrect !== null) {
      const prior = nextDigest.recentAccuracy ?? 0.5;
      const weight = 1 / rollingN;
      nextDigest.recentAccuracy =
        (1 - weight) * prior + weight * (isCorrect ? 1 : 0);
    }
    if (
      typeof payload.conceptId === "string" &&
      payload.conceptId &&
      !nextDigest.touchedConceptIds.includes(payload.conceptId)
    ) {
      nextDigest.touchedConceptIds = [
        payload.conceptId,
        ...nextDigest.touchedConceptIds,
      ].slice(0, 20);
    }
  } else if (eventType === "SESSION_STARTED") {
    nextDigest.lastSessionAt = at.toISOString();
    if (typeof payload?.sessionId === "string") {
      nextWm.activeSessionId = payload.sessionId;
    }
    if (typeof payload?.conceptId === "string") {
      nextWm.focusConceptId = payload.conceptId;
    }
  } else if (
    eventType === "SESSION_COMPLETED" ||
    eventType === "SESSION_ABANDONED"
  ) {
    nextWm.activeSessionId = null;
  }

  return nextWm;
}
