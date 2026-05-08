/**
 * Phase 18 — PROOF question grading.
 *
 * V1 doesn't ship Lean 4 / formal verification (deferred per plan). The
 * student writes their proof as markdown + LaTeX; we pre-validate that
 * every LaTeX block renders cleanly via KaTeX, then route to the
 * generic open-response rubric grader for substantive feedback.
 *
 * The KaTeX render check is cheap (no sandbox, server-side only) and
 * gives the LLM grader confidence that the student's notation is at
 * least syntactically valid.
 */

import { checkProofRender, extractLatexBlocks } from "@/lib/sandbox";
import { gradeOpenResponseRubric } from "./open-response-grading";
import type { ProofSandboxConfig } from "@/lib/types/sandbox";
import type {
  GradeOpenResponseParent,
  GradeOpenResponseRubricResult,
} from "./open-response-grading";

export interface GradeProofAnswerArgs {
  parent: GradeOpenResponseParent;
  studentId: string;
  courseId: string;
  universityId: string | null;
  conceptId: string | null;
  conceptName: string | null;
  questionPrompt: string;
  rubric: { name: string; description: string; maxScore: number }[];
  baselineAnswer: string | null;
  /// Markdown + LaTeX source the student typed.
  studentMarkdown: string;
  sandboxConfig: ProofSandboxConfig;
}

export async function gradeProofAnswer(
  args: GradeProofAnswerArgs,
): Promise<GradeOpenResponseRubricResult> {
  const latexBlocks = extractLatexBlocks(args.studentMarkdown);
  const renderCheck = checkProofRender(latexBlocks);

  return gradeOpenResponseRubric({
    parent: args.parent,
    studentId: args.studentId,
    courseId: args.courseId,
    universityId: args.universityId,
    conceptId: args.conceptId,
    conceptName: args.conceptName,
    extendedType: "PROOF",
    questionPrompt: args.questionPrompt,
    studentAnswer: args.studentMarkdown,
    rubric: args.rubric,
    baselineAnswer: args.baselineAnswer,
    sandboxResult: null,
    mathResult: null,
    artifacts: {
      proof: {
        latexBlockCount: latexBlocks.length,
        rendersCleanly: renderCheck.rendersCleanly,
        latexErrors: renderCheck.latexErrors,
        expectedTheorem: args.sandboxConfig.expectedTheorem,
      },
    },
  });
}
