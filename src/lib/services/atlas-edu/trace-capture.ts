import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { AgentContext } from "@/lib/agents/types";
import type { AgentCapturePayload } from "@/lib/types/atlas-edu";

/**
 * Phase 20 — fire-and-forget persistent capture of a successful council
 * trace, used as training data for the distilled Atlas-Edu-LM.
 *
 * Gated behind `ATLAS_EDU_TRACE_CAPTURE === "1"` at the call site
 * (`councilCall`) so the schema is dormant until the operator turns
 * capture on per-university. We assert the gate here too in case the
 * service is called from an unexpected path. Errors are swallowed —
 * trace capture is observability, never business logic.
 */

export type CaptureTraceArgs = {
  agentId: string;
  promptVersion: string;
  ctx: AgentContext;
  /// `LearningSession.id` when applicable (from a session-engine call).
  /// Most council calls don't carry one — leave undefined.
  sessionId?: string | null;
  capture: AgentCapturePayload;
  /// Parsed council output (post-Zod). Stored verbatim so the dataset-builder
  /// can include it as the supervisory signal.
  finalOutput: unknown;
  /// When known, the verifier's score for this trace's output. Used by the
  /// dataset-builder's `minVerifierScore` filter; null when not run through
  /// the verifier (most non-verifier agents).
  verifierScore?: number | null;
  /// Optional curation tags (e.g. ["high_quality", "verifier_pass"]).
  tags?: string[];
};

export async function captureTrace(args: CaptureTraceArgs): Promise<void> {
  if (process.env.ATLAS_EDU_TRACE_CAPTURE !== "1") return;
  try {
    await db.agentTrainingTrace.create({
      data: {
        agentId: args.agentId,
        promptVersion: args.promptVersion,
        sessionId: args.sessionId ?? null,
        userId: args.ctx.studentId.startsWith("eval-") ? null : args.ctx.studentId,
        courseId:
          args.ctx.courseId && !args.ctx.courseId.startsWith("eval-course-")
            ? args.ctx.courseId
            : null,
        modelUsed: args.capture.modelUsed,
        systemPrompt: args.capture.systemPrompt,
        messages: args.capture.messages as unknown as object,
        toolDefinitions: args.capture.toolDefinitions as unknown as object,
        toolCalls: args.capture.toolCalls as unknown as object,
        finalOutput: (args.finalOutput ?? null) as unknown as object,
        rawCompletion: (args.capture.rawCompletion ?? null) as unknown as object,
        inputTokens: args.capture.inputTokens,
        outputTokens: args.capture.outputTokens,
        stopReason: args.capture.stopReason,
        verifierScore: args.verifierScore ?? null,
        tags: args.tags ?? [],
      },
    });
  } catch (err) {
    logger.error("atlas-edu trace capture failed", {
      agentId: args.agentId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
