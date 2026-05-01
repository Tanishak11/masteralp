/**
 * Phase 18 — MATH_DERIVATION question grading.
 *
 * Runs SymPy via the math bridge to get a deterministic equality
 * signal, then hands off to `gradeOpenResponseRubric` for the
 * approach + per-criterion rubric breakdown.
 */

import { checkSymbolicEquality } from "@/lib/sandbox";
import { gradeOpenResponseRubric } from "./open-response-grading";
import type { MathSandboxConfig } from "@/lib/types/sandbox";
import type {
  GradeOpenResponseParent,
  GradeOpenResponseRubricResult,
} from "./open-response-grading";

export interface GradeMathAnswerArgs {
  parent: GradeOpenResponseParent;
  studentId: string;
  courseId: string;
  universityId: string | null;
  conceptId: string | null;
  conceptName: string | null;
  questionPrompt: string;
  rubric: { name: string; description: string; maxScore: number }[];
  baselineAnswer: string | null;
  /// LaTeX source the student typed in the math editor.
  studentLatex: string;
  sandboxConfig: MathSandboxConfig;
}

export async function gradeMathAnswer(
  args: GradeMathAnswerArgs,
): Promise<GradeOpenResponseRubricResult> {
  const mathResult = await checkSymbolicEquality({
    studentInput: args.studentLatex,
    expectedExpression: args.sandboxConfig.expectedExpression,
    variables: args.sandboxConfig.variables,
    isLatex: true,
    timeLimitMs: args.sandboxConfig.timeLimitMs,
  });

  return gradeOpenResponseRubric({
    parent: args.parent,
    studentId: args.studentId,
    courseId: args.courseId,
    universityId: args.universityId,
    conceptId: args.conceptId,
    conceptName: args.conceptName,
    extendedType: "MATH_DERIVATION",
    questionPrompt: args.questionPrompt,
    studentAnswer: args.studentLatex,
    rubric: args.rubric,
    baselineAnswer: args.baselineAnswer,
    sandboxResult: null,
    mathResult,
    artifacts: {
      math: {
        status: mathResult.status,
        equal: mathResult.equal,
        simplifiedDiff: mathResult.simplifiedDiff,
        latex: mathResult.latex,
        errorMessage: mathResult.errorMessage,
        runtimeMs: mathResult.runtimeMs,
      },
    },
  });
}
