/**
 * Phase 18 — CODE question grading.
 *
 * Runs the student's source through the sandbox against the question's
 * test cases (the deterministic correctness signal), then hands the
 * sandbox result + student source to `gradeOpenResponseRubric` for the
 * approach + per-criterion rubric breakdown.
 */

import { runStudentCode } from "@/lib/sandbox";
import { gradeOpenResponseRubric } from "./open-response-grading";
import type { CodeSandboxConfig } from "@/lib/types/sandbox";
import type {
  GradeOpenResponseParent,
  GradeOpenResponseRubricResult,
} from "./open-response-grading";

export interface GradeCodeAnswerArgs {
  parent: GradeOpenResponseParent;
  studentId: string;
  courseId: string;
  universityId: string | null;
  conceptId: string | null;
  conceptName: string | null;
  questionPrompt: string;
  rubric: { name: string; description: string; maxScore: number }[];
  baselineAnswer: string | null;
  studentSource: string;
  sandboxConfig: CodeSandboxConfig;
}

export async function gradeCodeAnswer(
  args: GradeCodeAnswerArgs,
): Promise<GradeOpenResponseRubricResult> {
  const sandboxResult = await runStudentCode({
    language: args.sandboxConfig.language,
    source: args.studentSource,
    testCases: args.sandboxConfig.testCases,
    timeLimitMs: args.sandboxConfig.timeLimitMs,
    persist: {
      userId: args.studentId,
      courseId: args.courseId,
      // SandboxRun only links to AttemptResponse — for session-question
      // grades we leave it null and rely on userId/createdAt for /ops.
      responseId:
        args.parent.kind === "attempt_response"
          ? args.parent.responseId
          : null,
    },
  });

  return gradeOpenResponseRubric({
    parent: args.parent,
    studentId: args.studentId,
    courseId: args.courseId,
    universityId: args.universityId,
    conceptId: args.conceptId,
    conceptName: args.conceptName,
    extendedType: "CODE",
    questionPrompt: args.questionPrompt,
    studentAnswer: args.studentSource,
    rubric: args.rubric,
    baselineAnswer: args.baselineAnswer,
    sandboxResult,
    mathResult: null,
    artifacts: {
      sandbox: {
        status: sandboxResult.status,
        runtimeMs: sandboxResult.runtimeMs,
        testResults: sandboxResult.testResults,
        stdout: sandboxResult.stdout,
        stderr: sandboxResult.stderr,
      },
    },
  });
}
