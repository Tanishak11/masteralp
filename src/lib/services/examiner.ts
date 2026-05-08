import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import {
  examinerAgent,
  criticAgent,
  type ExaminerOutput,
  type CriticOutput,
  type VerifierOutput,
} from "@/lib/agents/definitions/council";
import { verifyExaminerQuestion } from "@/lib/agents/council/verify";
import { trackVerifierFlagged } from "./events";

/**
 * Examiner — Phase 7 service layer.
 *
 * Wraps the Examiner council agent with a Critic-verification pass so
 * generated questions never reach a student without cross-checking.
 *
 * Flow:
 *   1. Examiner generates a candidate question targeting a concept,
 *      optionally a misconception, optionally a preferred analogy.
 *   2. Critic solves it cold, validates the answer key + rubric +
 *      citations, returns approve / revise / reject.
 *   3. On revise: the Examiner gets one retry with the Critic's issues
 *      fed in.
 *   4. On reject or repeated revise: return null and let the caller
 *      fall back to the bank.
 *
 * The orchestration layer (Phase 7 session-engine + Phase 9 BOSS)
 * calls into this. The dev/staff API route POST /examiner/generate
 * exists for smoke testing without going through the engine.
 */

export type GenerateAndVerifyArgs = {
  studentId: string;
  courseId: string;
  universityId?: string | null;
  conceptId: string;
  conceptName?: string | null;
  /** Optional IRT logit difficulty target (Phase 9). */
  targetDifficulty?: number | null;
  /** Optional misconception to surface or correct. */
  misconception?: { label: string; description: string } | null;
  /** Optional analogy domain from PREFERENCE memory. */
  preferredAnalogy?: string | null;
  /** Phase 18 — when set, request an extended-type question shape. */
  targetExtendedType?:
    | "CODE"
    | "MATH_DERIVATION"
    | "PROOF"
    | "OPEN_RESPONSE_RUBRIC"
    | null;
};

export type GenerateAndVerifyResult = {
  question: ExaminerOutput;
  critic: CriticOutput;
  /** Whether the question is safe to ship. Mirrors critic.verdict==="approve". */
  approved: boolean;
  /** Number of generation attempts (1 = first try, 2 = one retry). */
  attempts: number;
  /**
   * Phase 26 — set when the Critic narrowly approved (confidence
   * 0.7..0.85) but the Verifier flagged the question after the retry
   * budget was exhausted. Callers persisting a `QuestionCandidate`
   * should mirror this flag onto the row so the professor review queue
   * can surface it.
   */
  humanReviewRequired?: boolean;
  /**
   * Phase 26 — the Verifier's last verdict, if it ran. Useful for the
   * professor review tooltip + audit trail.
   */
  verifier?: VerifierOutput;
};

const MAX_ATTEMPTS = 2;
/// Critic confidence ≥ this threshold ships without invoking the Verifier.
const CRITIC_CONFIDENCE_HIGH_BAR = 0.85;

export async function generateAndVerify(
  args: GenerateAndVerifyArgs,
): Promise<GenerateAndVerifyResult | null> {
  let lastIssues: CriticOutput["issues"] = [];

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let questionResult;
    try {
      questionResult = await councilCall({
        agent: examinerAgent,
        ctx: {
          studentId: args.studentId,
          courseId: args.courseId,
          universityId: args.universityId ?? null,
        },
        input: {
          studentId: args.studentId,
          courseId: args.courseId,
          conceptId: args.conceptId,
          targetDifficulty: args.targetDifficulty ?? null,
          misconception: args.misconception ?? null,
          preferredAnalogy: args.preferredAnalogy ?? null,
          // Phase 18 — legacy callers default to legacy MCQ/text. Extended-
          // type generation is opted into via a new args field below.
          targetExtendedType: args.targetExtendedType ?? null,
        },
      });
    } catch (err) {
      logger.warn("Examiner generation failed", {
        attempt,
        conceptId: args.conceptId,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }

    let criticResult;
    try {
      criticResult = await councilCall({
        agent: criticAgent,
        ctx: {
          studentId: args.studentId,
          courseId: args.courseId,
          universityId: args.universityId ?? null,
        },
        input: {
          artifact: {
            kind: "question" as const,
            questionText: questionResult.output.questionText,
            questionType: questionResult.output.questionType,
            options: questionResult.output.options,
            answerKey: questionResult.output.answerKey,
            rubric: questionResult.output.rubric,
          },
          conceptId: args.conceptId,
          conceptName: args.conceptName ?? null,
        },
      });
    } catch (err) {
      // Critic failure: fail safe — don't ship an unverified question.
      logger.warn("Critic call failed; treating as unverified", {
        conceptId: args.conceptId,
        error: err instanceof Error ? err.message : String(err),
      });
      return {
        question: questionResult.output,
        critic: {
          verdict: "reject",
          confidence: 0,
          issues: [
            {
              kind: "other",
              message: "Critic unavailable; refusing to ship unverified.",
            },
          ],
          summary: "Critic call failed.",
        },
        approved: false,
        attempts: attempt,
      };
    }

    const { verdict, confidence } = criticResult.output;
    const approved = verdict === "approve" && confidence >= 0.7;

    if (approved) {
      // Critic is confident enough → ship without invoking the Verifier.
      if (confidence >= CRITIC_CONFIDENCE_HIGH_BAR) {
        return {
          question: questionResult.output,
          critic: criticResult.output,
          approved: true,
          attempts: attempt,
        };
      }

      // Phase 26 — Critic narrowly approved (confidence in [0.7, 0.85)).
      // Verifier solves the question cold and confirms the answer key.
      let verifierResult;
      try {
        verifierResult = await verifyExaminerQuestion({
          ctx: {
            studentId: args.studentId,
            courseId: args.courseId,
            universityId: args.universityId ?? null,
          },
          conceptId: args.conceptId,
          conceptName: args.conceptName ?? null,
          question: questionResult.output,
          criticOutput: criticResult.output,
        });
      } catch (err) {
        logger.warn("Verifier call failed; treating as unverified", {
          conceptId: args.conceptId,
          error: err instanceof Error ? err.message : String(err),
        });
        return {
          question: questionResult.output,
          critic: criticResult.output,
          approved: false,
          attempts: attempt,
        };
      }

      if (verifierResult.output.verdict === "pass") {
        return {
          question: questionResult.output,
          critic: criticResult.output,
          approved: true,
          attempts: attempt,
          verifier: verifierResult.output,
        };
      }

      // Verifier flagged. If we have retries left, feed the disagreement
      // back into the Examiner's misconception hint slot — same channel
      // as the Critic-revise feedback path below.
      if (attempt === MAX_ATTEMPTS) {
        trackVerifierFlagged({
          userId: args.studentId,
          courseId: args.courseId,
          conceptId: args.conceptId,
          targetType: "QuestionCandidate",
          reason: verifierResult.output.summary,
          confidence: verifierResult.output.confidence,
        });
        return {
          question: questionResult.output,
          critic: criticResult.output,
          approved: false,
          attempts: attempt,
          humanReviewRequired: true,
          verifier: verifierResult.output,
        };
      }
      args = mergeVerifierFeedbackIntoArgs(args, verifierResult.output);
      continue;
    }

    if (verdict === "reject" || attempt === MAX_ATTEMPTS) {
      return {
        question: questionResult.output,
        critic: criticResult.output,
        approved: false,
        attempts: attempt,
      };
    }

    // verdict === "revise" with attempts left → loop, but feed the
    // Critic's issues into the next Examiner call's misconception
    // hint slot so the prompt naturally addresses them.
    lastIssues = criticResult.output.issues;
    if (!args.misconception && lastIssues.length > 0) {
      args = {
        ...args,
        misconception: {
          label: "Critic feedback",
          description: lastIssues
            .map((i) => `${i.kind}: ${i.message}`)
            .join(" | ")
            .slice(0, 560),
        },
      };
    }
  }

  return null;
}

/**
 * Phase 26 — fold Verifier issues into the Examiner's misconception hint
 * slot (same channel as Critic-revise feedback). On the next loop iter the
 * Examiner sees the disagreement and addresses it.
 */
function mergeVerifierFeedbackIntoArgs(
  args: GenerateAndVerifyArgs,
  verifier: VerifierOutput,
): GenerateAndVerifyArgs {
  const description = verifier.issues
    .map((i) => `${i.type}:${i.severity} — ${i.evidence}`)
    .join(" | ")
    .slice(0, 560);
  if (!description) return args;
  return {
    ...args,
    misconception: {
      label: "Verifier feedback",
      description,
    },
  };
}
