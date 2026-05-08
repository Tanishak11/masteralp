import { councilCall } from "./dispatch";
import type { CouncilCallResult, AgentContext } from "./types";
import {
  verifierAgent,
  verifierOutputSchema,
  type VerifierOutput,
  type StrategistOutput,
  type ExaminerOutput,
  type CriticOutput,
  type DiagnosticianOutput,
  type OpenResponseGraderOutput,
} from "../definitions/council";

/**
 * Phase 26 — typed wrappers around `councilCall(verifierAgent, ...)`.
 *
 * The Verifier is a single agent with three discriminated input modes. These
 * wrappers build the `mode`-tagged input for each call site so callers don't
 * have to hand-assemble the discriminated union.
 *
 * Triggered selectively (cost-controlled). See verifier.ts for the trigger
 * conditions per mode.
 */

export type VerifierCallResult = CouncilCallResult<typeof verifierOutputSchema>;

type ExamHorizonEntry = {
  examName: string;
  dueDate: string;
  weightPct: number;
};

type RecentResponse = {
  questionId: string;
  isCorrect: boolean;
  confidence: "VERY_LOW" | "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH" | null;
  timeMs: number | null;
  errorTag: string | null;
};

/**
 * Verify a Strategist plan against its examHorizon + today anchor. Trigger
 * gated by the call site (first-plan-ever or examHorizon hash mismatch).
 */
export async function verifyStrategistPlan(args: {
  ctx: AgentContext;
  studentId: string;
  courseId: string;
  today: string;
  plan: StrategistOutput;
  examHorizon: ExamHorizonEntry[];
}): Promise<VerifierCallResult> {
  return councilCall({
    agent: verifierAgent,
    ctx: args.ctx,
    input: {
      mode: "verify_strategist_plan",
      studentId: args.studentId,
      courseId: args.courseId,
      today: args.today,
      plan: args.plan,
      examHorizon: args.examHorizon,
    },
  });
}

/**
 * Verify an Examiner-generated question after the Critic narrowly approved
 * it (verdict=approve, confidence in [0.7, 0.85)). Verifier solves the
 * question cold and confirms the answer key.
 */
export async function verifyExaminerQuestion(args: {
  ctx: AgentContext;
  conceptId: string;
  conceptName: string | null;
  question: ExaminerOutput;
  criticOutput: CriticOutput;
}): Promise<VerifierCallResult> {
  return councilCall({
    agent: verifierAgent,
    ctx: args.ctx,
    input: {
      mode: "verify_examiner_question",
      conceptId: args.conceptId,
      conceptName: args.conceptName,
      question: args.question,
      criticOutput: args.criticOutput,
    },
  });
}

/**
 * Verify a Diagnostician inference against the recentResponses trace it
 * was drawn from. Wrapper is ready; live call site will be added in the
 * phase that wires Diagnostician into the session loop.
 */
export async function verifyDiagnosticianInference(args: {
  ctx: AgentContext;
  studentId: string;
  courseId: string;
  conceptId: string;
  inference: DiagnosticianOutput;
  recentResponses: RecentResponse[];
}): Promise<VerifierCallResult> {
  return councilCall({
    agent: verifierAgent,
    ctx: args.ctx,
    input: {
      mode: "verify_diagnostician_inference",
      studentId: args.studentId,
      courseId: args.courseId,
      conceptId: args.conceptId,
      inference: args.inference,
      recentResponses: args.recentResponses,
    },
  });
}

/**
 * Phase 18 — verify a rubric grade. Trigger gated by the call site
 * (open-response grader confidence in [0.7, 0.85) OR sandbox/math
 * deterministic signal disagrees with grader's correctnessScore).
 */
export async function verifyRubricGrade(args: {
  ctx: AgentContext;
  conceptId: string | null;
  conceptName: string | null;
  extendedType: "CODE" | "MATH_DERIVATION" | "PROOF" | "OPEN_RESPONSE_RUBRIC" | null;
  questionPrompt: string;
  studentAnswer: string;
  rubric: { name: string; description: string; maxScore: number }[];
  graderOutput: OpenResponseGraderOutput;
  sandboxResult: {
    status: "success" | "failure" | "timeout" | "error";
    testResults: {
      name: string;
      passed: boolean;
      runtimeMs: number | null;
      errorMessage: string | null;
    }[];
  } | null;
  mathResult: {
    equal: boolean;
    simplifiedDiff: string | null;
  } | null;
}): Promise<VerifierCallResult> {
  return councilCall({
    agent: verifierAgent,
    ctx: args.ctx,
    input: {
      mode: "verify_rubric_grade",
      conceptId: args.conceptId,
      conceptName: args.conceptName,
      extendedType: args.extendedType,
      questionPrompt: args.questionPrompt,
      studentAnswer: args.studentAnswer,
      rubric: args.rubric,
      graderOutput: args.graderOutput,
      sandboxResult: args.sandboxResult,
      mathResult: args.mathResult,
    },
  });
}

/**
 * Generic verify-and-retry loop. Used by the Strategist call site (the
 * Examiner inlines the same pattern inside its existing critic loop so
 * the two retry budgets compose cleanly).
 *
 *   maxRetries = 2 → up to 3 verify calls (initial + 2 regenerations).
 *
 * On the final retry still flagging, returns `{ humanReviewRequired: true,
 * lastVerdict }` and the caller persists the flag on the relevant record.
 */
export async function runVerifyLoop(args: {
  verify: () => Promise<VerifierCallResult>;
  regenerate: (feedback: { issues: VerifierOutput["issues"] }) => Promise<void>;
  maxRetries: number;
}): Promise<{
  humanReviewRequired: boolean;
  lastVerdict: VerifierOutput | null;
}> {
  let lastVerdict: VerifierOutput | null = null;
  for (let attempt = 0; attempt <= args.maxRetries; attempt++) {
    const result = await args.verify();
    lastVerdict = result.output;
    if (result.output.verdict === "pass") {
      return { humanReviewRequired: false, lastVerdict };
    }
    if (attempt === args.maxRetries) {
      return { humanReviewRequired: true, lastVerdict };
    }
    await args.regenerate({ issues: result.output.issues });
  }
  // Unreachable (the loop always returns inside its body), but TS needs it.
  return { humanReviewRequired: true, lastVerdict };
}
