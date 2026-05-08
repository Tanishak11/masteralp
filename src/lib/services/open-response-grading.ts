/**
 * Phase 18 — `gradeOpenResponseRubric` orchestrator.
 *
 * The shared grading pipeline behind every extendedType. Per-type
 * wrappers (`code-grading.ts`, `math-grading.ts`, `proof-grading.ts`)
 * compute the deterministic correctness signal first, then call this
 * to:
 *   1. Invoke the Open-Response Grader council agent.
 *   2. If grader confidence is borderline OR the deterministic signal
 *      disagrees with `correctnessScore`, invoke the Verifier in
 *      `verify_rubric_grade` mode.
 *   3. Persist an `OpenResponseGrade` row.
 *   4. Update `AttemptResponse.aiScore` / `aiScoreConfidence` /
 *      `aiExplanation` so the legacy display path keeps working.
 *
 * Returns the persisted `OpenResponseGrade` row.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import { verifyRubricGrade } from "@/lib/agents/council/verify";
import {
  openResponseGraderAgent,
  type OpenResponseGraderInput,
  type OpenResponseGraderOutput,
} from "@/lib/agents/definitions/council";
import type {
  RubricBreakdown,
  RubricCriterionScore,
  SandboxRunResult,
  MathCheckResult,
} from "@/lib/types/sandbox";
import type { OpenResponseGrade } from "@/generated/prisma/client";

const VERIFIER_HIGH_BAR = 0.85;
const VERIFIER_LOW_BAR = 0.7;
/// If grader's correctnessScore disagrees with the deterministic signal
/// by more than this, the Verifier is invoked even on a high-confidence
/// grade.
const CORRECTNESS_TOLERANCE = 0.1;

/// Polymorphic parent — either an assessment-attempt response or a
/// study-session question. Exactly one path is taken.
export type GradeOpenResponseParent =
  | { kind: "attempt_response"; responseId: string }
  | { kind: "session_question"; sessionQuestionId: string };

export interface GradeOpenResponseRubricArgs {
  parent: GradeOpenResponseParent;
  studentId: string;
  courseId: string;
  universityId: string | null;
  conceptId: string | null;
  conceptName: string | null;
  extendedType:
    | "CODE"
    | "MATH_DERIVATION"
    | "PROOF"
    | "OPEN_RESPONSE_RUBRIC"
    | null;
  questionPrompt: string;
  studentAnswer: string;
  rubric: { name: string; description: string; maxScore: number }[];
  baselineAnswer: string | null;
  /// Pre-computed deterministic signal. Pass null when not applicable.
  sandboxResult: SandboxRunResult | null;
  mathResult: MathCheckResult | null;
  /// Optional artifacts (raw stdout/stderr/test details) persisted on
  /// `OpenResponseGrade.artifacts` for the audit trail.
  artifacts?: object | null;
}

export interface GradeOpenResponseRubricResult {
  grade: OpenResponseGrade;
  breakdown: RubricBreakdown;
  /// Combined score on 0..1, ready to feed into AttemptResponse.aiScore
  /// (blended approach 0.4 + correctness 0.6 by default).
  blendedScore: number;
}

export async function gradeOpenResponseRubric(
  args: GradeOpenResponseRubricArgs,
): Promise<GradeOpenResponseRubricResult> {
  const startedAt = Date.now();

  // Build grader input. Strip everything the grader doesn't need to
  // keep token usage tight.
  const graderInput: OpenResponseGraderInput = {
    conceptId: args.conceptId,
    conceptName: args.conceptName,
    extendedType: args.extendedType,
    questionPrompt: args.questionPrompt,
    studentAnswer: args.studentAnswer,
    rubric: args.rubric,
    baselineAnswer: args.baselineAnswer,
    sandboxResult: args.sandboxResult
      ? {
          status: args.sandboxResult.status,
          testResults: args.sandboxResult.testResults.map((r) => ({
            name: r.name,
            passed: r.passed,
            runtimeMs: r.runtimeMs,
            errorMessage: r.errorMessage,
          })),
          stdout: args.sandboxResult.stdout || null,
          stderr: args.sandboxResult.stderr || null,
        }
      : null,
    mathResult: args.mathResult
      ? {
          equal: args.mathResult.equal,
          simplifiedDiff: args.mathResult.simplifiedDiff,
          studentLatex: args.mathResult.latex,
        }
      : null,
  };

  let graderOutput: OpenResponseGraderOutput;
  let graderPromptVersion: string | undefined;
  try {
    const callResult = await councilCall({
      agent: openResponseGraderAgent,
      ctx: {
        studentId: args.studentId,
        courseId: args.courseId,
        universityId: args.universityId,
      },
      input: graderInput,
    });
    graderOutput = callResult.output;
    graderPromptVersion = callResult.promptVersion;
  } catch (err) {
    logger.error("open-response-grader call failed; falling back", {
      err: err instanceof Error ? err.message : String(err),
      conceptId: args.conceptId,
    });
    graderOutput = fallbackGraderOutput(args);
  }

  // Decide whether to invoke the Verifier:
  //   * borderline grader confidence, OR
  //   * deterministic signal disagrees with correctnessScore by >0.1.
  const determCorrectness = deriveDeterministicCorrectness(args);
  const correctnessMismatch =
    determCorrectness !== null &&
    Math.abs(determCorrectness - graderOutput.correctnessScore) >
      CORRECTNESS_TOLERANCE;
  const borderlineConfidence =
    graderOutput.confidence >= VERIFIER_LOW_BAR &&
    graderOutput.confidence < VERIFIER_HIGH_BAR;
  const shouldVerify = borderlineConfidence || correctnessMismatch;

  let verifierVerdict: "pass" | "flag" | null = null;
  let humanReviewRequired = false;

  if (shouldVerify) {
    try {
      const verifierCall = await verifyRubricGrade({
        ctx: {
          studentId: args.studentId,
          courseId: args.courseId,
          universityId: args.universityId,
        },
        conceptId: args.conceptId,
        conceptName: args.conceptName,
        extendedType: args.extendedType,
        questionPrompt: args.questionPrompt,
        studentAnswer: args.studentAnswer,
        rubric: args.rubric,
        graderOutput,
        sandboxResult: args.sandboxResult
          ? {
              status: args.sandboxResult.status,
              testResults: args.sandboxResult.testResults.map((r) => ({
                name: r.name,
                passed: r.passed,
                runtimeMs: r.runtimeMs,
                errorMessage: r.errorMessage,
              })),
            }
          : null,
        mathResult: args.mathResult
          ? {
              equal: args.mathResult.equal,
              simplifiedDiff: args.mathResult.simplifiedDiff,
            }
          : null,
      });
      verifierVerdict = verifierCall.output.verdict;
      humanReviewRequired = verifierVerdict === "flag";
    } catch (err) {
      logger.warn("verifier call failed; persisting grade without verifier", {
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Clamp correctnessScore to the deterministic signal when one is
  // present and the verifier flagged a mismatch.
  let finalCorrectness = graderOutput.correctnessScore;
  if (humanReviewRequired && determCorrectness !== null) {
    finalCorrectness = determCorrectness;
  }

  const blendedScore = clamp01(
    0.4 * graderOutput.approachScore + 0.6 * finalCorrectness,
  );

  const rubricScores: RubricCriterionScore[] = graderOutput.rubricScores.map(
    (r) => ({
      criterion: r.criterion,
      score: r.score,
      maxScore: r.maxScore,
      justification: r.justification,
    }),
  );

  const breakdown: RubricBreakdown = {
    approachScore: graderOutput.approachScore,
    correctnessScore: finalCorrectness,
    rubricScores,
    feedback: graderOutput.feedback,
    humanReviewRequired,
  };

  // Persist the grade row keyed off whichever parent applies.
  const grade = await db.openResponseGrade.create({
    data: {
      responseId:
        args.parent.kind === "attempt_response" ? args.parent.responseId : null,
      sessionQuestionId:
        args.parent.kind === "session_question"
          ? args.parent.sessionQuestionId
          : null,
      approachScore: graderOutput.approachScore,
      correctnessScore: finalCorrectness,
      rubricScores: rubricScores as unknown as object,
      graderModel: "gpt-4o",
      graderPromptVersion: graderPromptVersion ?? null,
      criticConfidence: graderOutput.confidence,
      verifierVerdict,
      humanReviewRequired,
      artifacts: args.artifacts as object | undefined,
      latencyMs: Date.now() - startedAt,
    },
  });

  // Update parent legacy fields so the existing display paths keep working.
  if (args.parent.kind === "attempt_response") {
    await db.attemptResponse.update({
      where: { id: args.parent.responseId },
      data: {
        aiScore: blendedScore,
        aiScoreConfidence: graderOutput.confidence,
        aiExplanation: graderOutput.feedback,
      },
    });
  }
  // Note: SessionQuestion.score is updated by the caller in
  // session-engine `answerQuestion()`. We keep that responsibility there
  // because answerQuestion already does the SessionQuestion.update with
  // confidenceBefore/timeToAnswerMs/answeredAt as a single write.

  // Audit events.
  try {
    await db.learningEvent.create({
      data: {
        type: "OPEN_RESPONSE_GRADED",
        userId: args.studentId,
        courseId: args.courseId,
        conceptId: args.conceptId,
        payload: {
          parentKind: args.parent.kind,
          parentId:
            args.parent.kind === "attempt_response"
              ? args.parent.responseId
              : args.parent.sessionQuestionId,
          extendedType: args.extendedType,
          approach: graderOutput.approachScore,
          correctness: finalCorrectness,
          confidence: graderOutput.confidence,
          verifierVerdict,
          humanReviewRequired,
        } as unknown as object,
      },
    });
    if (humanReviewRequired) {
      await db.learningEvent.create({
        data: {
          type: "RUBRIC_VERIFIER_FLAGGED",
          userId: args.studentId,
          courseId: args.courseId,
          conceptId: args.conceptId,
          payload: {
            parentKind: args.parent.kind,
            parentId:
              args.parent.kind === "attempt_response"
                ? args.parent.responseId
                : args.parent.sessionQuestionId,
            extendedType: args.extendedType,
          } as unknown as object,
        },
      });
    }
  } catch {
    // event write failures shouldn't break grading
  }

  return { grade, breakdown, blendedScore };
}

function deriveDeterministicCorrectness(
  args: GradeOpenResponseRubricArgs,
): number | null {
  if (args.sandboxResult) {
    const total = args.sandboxResult.testResults.length;
    if (total === 0) return null;
    const passed = args.sandboxResult.testResults.filter((r) => r.passed).length;
    return passed / total;
  }
  if (args.mathResult) {
    return args.mathResult.equal ? 1 : 0;
  }
  return null;
}

function fallbackGraderOutput(
  args: GradeOpenResponseRubricArgs,
): OpenResponseGraderOutput {
  // Heuristic fallback when the LLM call fails entirely. Use the
  // deterministic signal for correctnessScore; pessimistic 0.5 approach.
  const determCorrectness = deriveDeterministicCorrectness(args) ?? 0.5;
  return {
    approachScore: 0.5,
    correctnessScore: determCorrectness,
    rubricScores: args.rubric.map((c) => ({
      criterion: c.name,
      score: c.maxScore * determCorrectness,
      maxScore: c.maxScore,
      justification: "Auto-graded on deterministic signal (LLM unavailable).",
    })),
    feedback:
      "Automatic grading is temporarily limited. Your score reflects the deterministic test results; a richer review will follow.",
    confidence: 0.3,
  };
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}
