import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { SessionDirectorPhase } from "@/generated/prisma/enums";

/**
 * In-session phase decision — Phase 2.
 *
 * Called from /api/student/sessions/[sessionId]/answer/route.ts after the
 * existing engine grades a response and stages the next question. The
 * Director decides whether to *override* the engine's default progression
 * with one of three adaptive interventions:
 *
 *   - BRANCH_TO_PREREQ — diagnostician detected a prereq gap; pause this
 *     concept, queue a 5-10 min prereq drill, return to current after
 *   - ABORT            — 3+ rescues failed; stop, write BEHAVIOR memory,
 *                        schedule a different concept tomorrow
 *   - DEEPEN           — student is crushing it (≥5 in a row, low time);
 *                        skip the next scaffold and jump to BOSS
 *
 * Phase 2 ships HEURISTIC decisions (no LLM call on the hot path) so the
 * round-trip cost is a single DB write. Future phases plug Pedagogue +
 * Diagnostician in for the harder calls; the function signature here
 * doesn't change.
 *
 * Returns null when the engine should proceed normally (the vast
 * majority of answers).
 */

export type SessionDecisionInput = {
  sessionId: string;
  /// SessionQuestion.id of the answer just graded; null when triggered
  /// outside the post-answer hook.
  afterQuestionId: string | null;
  consecutiveCorrect: number;
  consecutiveWrong: number;
  rescueCount: number;
  /// True when the engine was about to advance to a phase that mattches
  /// "next scaffold" (TEACH/GUIDED/MIXED) — used by DEEPEN heuristic.
  nextDefaultPhase: string;
  /// Per-question latency in ms; used by DEEPEN heuristic.
  lastTimeMs: number | null;
};

export type SessionInterventionDecision = {
  chosenPhase: SessionDirectorPhase;
  reasoningLine: string;
  agentsCalled: string[];
};

/**
 * Decide whether to intervene in the default phase progression. Pure
 * heuristics today; later phases can wrap this with LLM calls when the
 * heuristics are uncertain.
 */
export function evaluateInSessionHeuristic(
  input: SessionDecisionInput,
): SessionInterventionDecision | null {
  // ABORT: too many failed rescues — stop with carry-forward.
  // The legacy engine triggers a single RESCUE on ≥2 wrong; we extend
  // by aborting after 3 rescues to a different concept tomorrow.
  if (input.rescueCount >= 3) {
    return {
      chosenPhase: "ABORT",
      reasoningLine:
        "We've worked through this together but the gap's still there. Let's pause and come back tomorrow with fresh eyes.",
      agentsCalled: ["heuristic"],
    };
  }

  // BRANCH_TO_PREREQ: 4+ consecutive wrong is a strong prereq-gap signal.
  // (Diagnostician will refine this in a later phase, but the heuristic
  // catches the most common case without an LLM round-trip.)
  //
  // TODO(phase-2-diagnostician): when the Diagnostician is wired in here,
  // run `verifyDiagnosticianInference` (src/lib/agents/council/verify.ts)
  // when `inference.posteriorOverMisconceptions[0].probability < 0.7` OR
  // `inference.unknownBucketProb > 0.4`. On flag-after-2-retries, persist
  // `humanReviewRequired = true` on whatever record stores the inference
  // (likely DiagnosticProfile — that table will need a column then) and
  // emit `trackVerifierFlagged({ targetType: "DiagnosticianInference" })`.
  if (input.consecutiveWrong >= 4) {
    return {
      chosenPhase: "BRANCH_TO_PREREQ",
      reasoningLine:
        "This concept builds on something earlier we should re-warm. 4-min prereq refresher — then we're back here.",
      agentsCalled: ["heuristic"],
    };
  }

  // DEEPEN: 5+ in a row, fast, on a scaffold phase that will only slow
  // a strong student down. Jump ahead to BOSS for the transfer challenge.
  const onScaffoldPhase =
    input.nextDefaultPhase === "TEACH" ||
    input.nextDefaultPhase === "GUIDED_PRACTICE" ||
    input.nextDefaultPhase === "MIXED_CHALLENGE";
  if (
    input.consecutiveCorrect >= 5 &&
    onScaffoldPhase &&
    input.lastTimeMs !== null &&
    input.lastTimeMs < 8_000
  ) {
    return {
      chosenPhase: "DEEPEN",
      reasoningLine:
        "You're nailing this. Let's skip ahead to a transfer challenge — same idea, novel context.",
      agentsCalled: ["heuristic"],
    };
  }

  // Otherwise: let the engine continue normally.
  return null;
}

/**
 * Persist a Director decision to session_director_decisions. Best-effort
 * — a logging failure must not break the upstream answer flow.
 */
export async function recordSessionDecision(args: {
  sessionId: string;
  afterQuestionId: string | null;
  inputSignals: SessionDecisionInput;
  decision: SessionInterventionDecision;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  model?: string | null;
}): Promise<void> {
  try {
    await db.sessionDirectorDecision.create({
      data: {
        sessionId: args.sessionId,
        afterQuestionId: args.afterQuestionId,
        inputSignals: args.inputSignals as unknown as object,
        chosenPhase: args.decision.chosenPhase,
        reasoningLine: args.decision.reasoningLine,
        agentsCalled: args.decision.agentsCalled,
        model: args.model ?? null,
        inputTokens: args.inputTokens ?? 0,
        outputTokens: args.outputTokens ?? 0,
        latencyMs: args.latencyMs,
      },
    });
  } catch (err) {
    logger.warn("recordSessionDecision: insert failed", {
      sessionId: args.sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Read the most recent decision for a session. Used by SessionPlayer to
 * fetch the latest reasoning ribbon line.
 */
export async function getLatestSessionDecision(
  sessionId: string,
): Promise<{
  chosenPhase: SessionDirectorPhase;
  reasoningLine: string;
  createdAt: Date;
} | null> {
  try {
    const row = await db.sessionDirectorDecision.findFirst({
      where: { sessionId },
      orderBy: { createdAt: "desc" },
      select: { chosenPhase: true, reasoningLine: true, createdAt: true },
    });
    return row;
  } catch (err) {
    logger.warn("getLatestSessionDecision: read failed", {
      sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/**
 * Compose the input + heuristic + persist into a single best-effort call.
 * The answer route uses this so it stays a one-liner. Returns the
 * decision (for the response payload) or null if no intervention.
 */
export async function decideNextPhase(
  input: SessionDecisionInput,
): Promise<SessionInterventionDecision | null> {
  const t0 = Date.now();
  const decision = evaluateInSessionHeuristic(input);
  if (!decision) return null;

  await recordSessionDecision({
    sessionId: input.sessionId,
    afterQuestionId: input.afterQuestionId,
    inputSignals: input,
    decision,
    latencyMs: Date.now() - t0,
  });
  return decision;
}
