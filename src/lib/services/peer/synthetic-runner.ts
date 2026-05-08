/**
 * Phase 19 — synthetic-peer runner.
 *
 * Wraps the `syntheticPeerAgent` for the SSE handler: takes the
 * running transcript + the student's last turn, calls the agent,
 * returns the next peer message (a single TranscriptMessage).
 *
 * The agent's output schema is `{ message, kind }`. We map `kind` to
 * a tiny prefix the UI can show (a "?" for questions, no prefix for
 * comments, a checkmark for wrap-ups).
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { SyntheticPeerOutput, TranscriptMessage } from "@/lib/types/peer";
import { syntheticPeerAgent } from "@/lib/agents/definitions/council/synthetic-peer";
import { councilCall } from "@/lib/agents/council/dispatch";

const SYNTHETIC_PEER_AUTHOR_ID = "synthetic-peer";

/**
 * Generate the next synthetic-peer turn. Returns null when the agent
 * call fails — caller decides whether to retry or skip.
 */
export async function generateSyntheticPeerTurn(args: {
  studentId: string;
  courseId: string | null;
  conceptId: string;
  conceptName: string;
  recentTranscript: TranscriptMessage[];
  studentLastTurn: string;
}): Promise<TranscriptMessage | null> {
  try {
    const result = await councilCall({
      agent: syntheticPeerAgent,
      input: {
        conceptId: args.conceptId,
        conceptName: args.conceptName,
        recentTranscript: args.recentTranscript.slice(-12),
        studentLastTurn: args.studentLastTurn,
      },
      ctx: {
        studentId: args.studentId,
        courseId: args.courseId,
      },
    });
    const output = result.output as SyntheticPeerOutput;
    return {
      role: "peer",
      authorId: SYNTHETIC_PEER_AUTHOR_ID,
      ts: new Date().toISOString(),
      text: output.message,
    };
  } catch (err) {
    logger.warn("generateSyntheticPeerTurn: agent call failed", {
      studentId: args.studentId,
      conceptId: args.conceptId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/**
 * Look up the focal concept's name. Used by the SSE handler to feed
 * the synthetic-peer agent without a separate import.
 */
export async function resolveConceptName(conceptId: string): Promise<string> {
  const c = await db.concept.findUnique({
    where: { id: conceptId },
    select: { name: true },
  });
  return c?.name ?? "the concept";
}
