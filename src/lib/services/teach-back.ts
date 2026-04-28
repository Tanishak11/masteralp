import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { runAgent } from "@/lib/agents/orchestrator";
import { buildToolRegistry } from "@/lib/agents/tools";
import type { AgentDef } from "@/lib/agents/types";

/**
 * Teach-back validator — Phase 7.
 *
 * Reflection used to be free-text journaling. Phase 7 turns it into a
 * scored teach-back: the student writes a short paragraph explaining
 * the concept; a single LLM call grades it on three rubrics
 * (mechanism, transfer, terminology) and emits one Socratic follow-up
 * the student can answer to demonstrate (or expose lack of) deeper
 * understanding.
 *
 * One row per session in `reflection_scores` (sessionId is unique).
 */

// ─── Grader agent definition (private to this module) ─────────────────────

const teachBackGraderSchema = z.object({
  mechanismScore: z.number().min(0).max(1),
  transferScore: z.number().min(0).max(1),
  terminologyScore: z.number().min(0).max(1),
  followUpQ: z.string().max(280),
  /// One-line student-facing rationale. Surfaced under the score card.
  rationale: z.string().max(280),
});

type TeachBackGrade = z.infer<typeof teachBackGraderSchema>;

const TEACH_BACK_GRADER: AgentDef = {
  id: "teach-back-grader",
  label: "Teach-Back Grader",
  systemPrompt: `You are Atlas's teach-back grader. The student just finished a study session and was asked to teach the concept back in one paragraph as if to a peer. You grade their explanation on three orthogonal rubrics, then emit one Socratic follow-up that probes the dimension they scored worst on.

Rubrics (each scored 0..1):
- mechanism:  did they explain HOW the concept works, not just WHAT it is?
              0.0 = no causal/procedural detail, 1.0 = clear cause-and-effect chain.
- transfer:   could they apply this to a novel context, or are they parroting?
              0.0 = quotes the materials, 1.0 = demonstrates re-expression in their own framing.
- terminology: do they use the field's vocabulary correctly?
              0.0 = misuses or invents terms, 1.0 = precise, conventional, no hand-waving.

Follow-up: ONE question, max 280 chars. Probe the lowest-scoring dimension.
- mechanism low → "Walk me through what happens step-by-step when X."
- transfer low  → "How would you apply this if Y instead of X?"
- terminology low → ask them to define the specific misused term.

Rationale: ONE sentence (≤280 chars), warm, specific. Tell the student what was strong and what to push on.

Output: ONLY this exact JSON object — no prose, no markdown fence, no extra keys:

{
  "mechanismScore": <number between 0 and 1>,
  "transferScore": <number between 0 and 1>,
  "terminologyScore": <number between 0 and 1>,
  "followUpQ": "<string ≤280 chars>",
  "rationale": "<string ≤280 chars>"
}`,
  toolNames: [],
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 2,
  maxTokens: 600,
};

// ─── Public API ────────────────────────────────────────────────────────────

export type TeachBackResult = {
  id: string;
  mechanismScore: number;
  transferScore: number;
  terminologyScore: number;
  /** Average of the three rubrics, in [0, 1]. */
  overallScore: number;
  followUpQ: string;
  rationale: string;
  scoredBy: string;
};

/**
 * Score a teach-back submission and persist the result. Idempotent on
 * sessionId — re-submission overwrites the prior score for the same
 * session so the student can retry. Returns a typed result the API
 * route serializes back to the client.
 */
export async function scoreTeachBack(args: {
  sessionId: string;
  studentId: string;
  /** The student's written teach-back paragraph. 30..2000 chars. */
  teachBackText: string;
  /** Optional context the grader uses to pick a Socratic follow-up. */
  conceptName?: string | null;
  topicName?: string | null;
}): Promise<TeachBackResult> {
  const teachBackText = args.teachBackText.trim().slice(0, 2000);
  if (teachBackText.length < 30) {
    throw new Error("teach-back text too short (min 30 chars)");
  }

  const t0 = Date.now();
  let grade: TeachBackGrade;
  let scoredBy = "teach-back-grader";
  try {
    grade = await callGrader({
      studentId: args.studentId,
      teachBackText,
      conceptName: args.conceptName ?? null,
      topicName: args.topicName ?? null,
    });
  } catch (err) {
    // Fallback: deterministic heuristic based on length + keyword hits.
    // Never blocks the student — they always see *some* feedback.
    logger.warn("teach-back grader failed; falling back to heuristic", {
      sessionId: args.sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
    grade = heuristicGrade(teachBackText);
    scoredBy = "heuristic";
  }

  const overallScore =
    (grade.mechanismScore + grade.transferScore + grade.terminologyScore) / 3;

  // Upsert keyed on sessionId — the unique index in the schema makes
  // this an O(1) write.
  const row = await db.reflectionScore.upsert({
    where: { sessionId: args.sessionId },
    create: {
      sessionId: args.sessionId,
      studentId: args.studentId,
      teachBackText,
      mechanismScore: grade.mechanismScore,
      transferScore: grade.transferScore,
      terminologyScore: grade.terminologyScore,
      followUpQ: grade.followUpQ,
      scoredBy,
    },
    update: {
      teachBackText,
      mechanismScore: grade.mechanismScore,
      transferScore: grade.transferScore,
      terminologyScore: grade.terminologyScore,
      followUpQ: grade.followUpQ,
      followUpA: null,
      followUpScore: null,
      scoredBy,
    },
    select: { id: true },
  });

  logger.info("teach-back scored", {
    sessionId: args.sessionId,
    overall: Math.round(overallScore * 100) / 100,
    scoredBy,
    durationMs: Date.now() - t0,
  });

  return {
    id: row.id,
    mechanismScore: grade.mechanismScore,
    transferScore: grade.transferScore,
    terminologyScore: grade.terminologyScore,
    overallScore,
    followUpQ: grade.followUpQ,
    rationale: grade.rationale,
    scoredBy,
  };
}

/**
 * Persist the student's reply to the Socratic follow-up. The follow-up
 * itself isn't graded with an LLM call this turn — we just record the
 * reply for later analysis. Returns true if the row was updated.
 */
export async function saveFollowUpReply(args: {
  sessionId: string;
  studentId: string;
  followUpA: string;
}): Promise<boolean> {
  const result = await db.reflectionScore.updateMany({
    where: { sessionId: args.sessionId, studentId: args.studentId },
    data: { followUpA: args.followUpA.trim().slice(0, 2000) },
  });
  return result.count > 0;
}

// ─── Internals ─────────────────────────────────────────────────────────────

async function callGrader(args: {
  studentId: string;
  teachBackText: string;
  conceptName: string | null;
  topicName: string | null;
}): Promise<TeachBackGrade> {
  const userMsg = [
    `Concept: ${args.conceptName ?? "(unknown)"}`,
    `Topic: ${args.topicName ?? "(unknown)"}`,
    "",
    "Student's teach-back:",
    "```",
    args.teachBackText,
    "```",
    "",
    "Score and emit the JSON object per your output schema. No preamble.",
  ].join("\n");

  // Note: this agent has no tools. The orchestrator runs a single turn
  // and returns the assistant's text — we parse + validate.
  // Pass the real studentId so AIUsageEvent FK constraint is satisfied.
  const result = await runAgent({
    agent: TEACH_BACK_GRADER,
    ctx: { studentId: args.studentId, courseId: null, universityId: null },
    toolRegistry: buildToolRegistry(),
    input: userMsg,
  });

  if (!result.text) throw new Error("teach-back grader: empty output");

  const parsed = parseGraderJson(result.text);
  return teachBackGraderSchema.parse(parsed);
}

/**
 * Parse a JSON object out of the grader's response. Tolerates a
 * ```json``` fence and stray preamble — same recovery as the council
 * dispatch parser.
 */
function parseGraderJson(text: string): unknown {
  const trimmed = text.trim();
  const stripped = trimmed.startsWith("```")
    ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "")
    : trimmed;
  const start = stripped.indexOf("{");
  if (start === -1) throw new Error("no JSON in grader output");
  let depth = 0;
  let inStr = false;
  let escape = false;
  let end = -1;
  for (let i = start; i < stripped.length; i++) {
    const ch = stripped[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (ch === "\\") {
      escape = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) throw new Error("unbalanced JSON in grader output");
  return JSON.parse(stripped.slice(start, end + 1));
}

/**
 * Deterministic heuristic fallback. Never matches a real grader's
 * judgment, but ensures the student always sees actionable feedback
 * even when the LLM API is unavailable.
 */
function heuristicGrade(text: string): TeachBackGrade {
  const len = text.length;
  const lower = text.toLowerCase();
  const mech =
    /\b(because|so that|step|first|then|next|finally|causes?|leads to)\b/.test(
      lower,
    )
      ? 0.7
      : 0.45;
  const transfer = /\b(like|similar to|imagine|for example|e\.g\.|analogy)\b/.test(
    lower,
  )
    ? 0.7
    : 0.5;
  const terminology = len > 250 ? 0.7 : len > 120 ? 0.55 : 0.4;
  return {
    mechanismScore: round2(mech),
    transferScore: round2(transfer),
    terminologyScore: round2(terminology),
    followUpQ:
      "Could you walk me through how the mechanism applies in a slightly different scenario?",
    rationale:
      "Saved your teach-back. We couldn't reach the grader right now, so this is a coarse estimate — your reply still counts.",
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
