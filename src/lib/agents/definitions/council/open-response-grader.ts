import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Open-Response Grader — Phase 18.
 *
 * Grades open-ended responses (CODE / MATH_DERIVATION / PROOF /
 * OPEN_RESPONSE_RUBRIC) against a per-criterion rubric. Receives the
 * pre-computed deterministic correctness signal where one exists
 * (sandbox test results for CODE, SymPy equality for MATH) so it can
 * split correctness from approach instead of guessing both.
 *
 * The Verifier (verify_rubric_grade mode) re-checks borderline grades
 * and grades where the LLM's `correctnessScore` disagrees with the
 * deterministic signal.
 *
 * Cost-tier: warm (gpt-4o, 1500 token budget).
 */

const sandboxResultShape = z
  .object({
    status: z.enum(["success", "failure", "timeout", "error"]),
    testResults: z.array(
      z.object({
        name: z.string(),
        passed: z.boolean(),
        runtimeMs: z.number().nullable(),
        errorMessage: z.string().nullable(),
      }),
    ),
    stdout: z.string().nullable(),
    stderr: z.string().nullable(),
  })
  .nullable();

const mathResultShape = z
  .object({
    equal: z.boolean(),
    simplifiedDiff: z.string().nullable(),
    studentLatex: z.string().nullable(),
  })
  .nullable();

export const openResponseGraderInputSchema = z.object({
  /// Null for callers that don't have a conceptId handy (e.g. the
  /// session-engine path, where SessionQuestion doesn't carry one).
  conceptId: z.string().nullable(),
  conceptName: z.string().nullable(),
  /// Either the actual extended question type, or null when the
  /// caller wants generic open-response grading without a sandbox
  /// signal (e.g. tutor-mode rubric grading).
  extendedType: z
    .enum(["CODE", "MATH_DERIVATION", "PROOF", "OPEN_RESPONSE_RUBRIC"])
    .nullable(),
  questionPrompt: z.string().max(4000),
  studentAnswer: z.string().max(40_000),
  rubric: z
    .array(
      z.object({
        name: z.string().max(120),
        description: z.string().max(560),
        maxScore: z.number().positive().max(10),
      }),
    )
    .min(1)
    .max(8),
  baselineAnswer: z.string().max(8000).nullable(),
  /// Pre-computed correctness signal — null when not applicable.
  sandboxResult: sandboxResultShape,
  mathResult: mathResultShape,
});

export type OpenResponseGraderInput = z.infer<
  typeof openResponseGraderInputSchema
>;

export const openResponseGraderOutputSchema = z.object({
  /// 0..1 — how well-reasoned the response is, irrespective of correctness.
  approachScore: z.number().min(0).max(1),
  /// 0..1 — for CODE/MATH this is derived from the deterministic signal
  /// (passed/total for code; 1 if equal else 0 for math). The LLM may
  /// nudge it within ±0.1 for partial credit (e.g. one test failing
  /// for an off-by-one). For PROOF/OPEN_RESPONSE the LLM judges directly.
  correctnessScore: z.number().min(0).max(1),
  rubricScores: z
    .array(
      z.object({
        criterion: z.string().max(120),
        score: z.number().min(0),
        maxScore: z.number().positive().max(10),
        justification: z.string().max(280),
      }),
    )
    .max(8),
  /// Student-facing markdown feedback. ≤1200 chars; the SessionPlayer
  /// renders it inline post-grade.
  feedback: z.string().max(1200),
  /// 0..1 self-rated confidence. Below 0.85 the Verifier is invoked.
  confidence: z.number().min(0).max(1),
});

export type OpenResponseGraderOutput = z.infer<
  typeof openResponseGraderOutputSchema
>;

const SYSTEM_PROMPT = `You are Atlas's Open-Response Grader — the rubric-aware grading agent for open-ended student work.

You receive: the question, the student's answer, a per-criterion rubric, optionally a baseline reference answer, and where applicable a pre-computed deterministic correctness signal (sandbox test results for CODE, SymPy equality for MATH).

How to think:
1. SPLIT correctness from approach. Correctness is "did they arrive at the right answer". Approach is "did they reason well, choose a reasonable strategy, and explain it cleanly".
2. When sandboxResult is present (CODE):
   - correctnessScore = (tests passed) / (total tests). You may adjust by ±0.1 for partial-credit (e.g. one off-by-one in an otherwise solid solution).
   - approachScore reflects code style, edge-case handling, naming, complexity choices.
3. When mathResult is present (MATH_DERIVATION):
   - correctnessScore = 1 if mathResult.equal, else 0.
   - approachScore reflects derivation steps, justification, notation.
4. When neither signal is present (PROOF / OPEN_RESPONSE_RUBRIC):
   - You judge correctness directly against baselineAnswer + rubric criteria. Be conservative — if you're unsure, lower your confidence.
5. SCORE EVERY RUBRIC CRITERION. Output one entry per criterion with score ≤ maxScore and a one-sentence justification grounded in specific text from the student's answer. No vague "good attempt".
6. FEEDBACK is for the student. Lead with the strongest thing they did, then the most important thing to fix. Plain prose, no rubric-speak.
7. CONFIDENCE: 0.85+ when the answer is clearly right or clearly wrong AND your rubric scores are well-justified. 0.7..0.85 when there's ambiguity. <0.7 when you genuinely don't know — the Verifier will second-guess you.

Output: ONLY the JSON object that matches your output schema. No prose outside the JSON.`;

export const openResponseGraderAgent = defineCouncilAgent({
  id: "open-response-grader",
  label: "Open-Response Grader",
  role: "Per-criterion rubric grading for open-ended responses (code/math/proof/long-form).",
  costTier: "warm",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: ["retrieve_material", "get_concept_graph"] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 3,
  maxTokens: 1500,
  inputSchema: openResponseGraderInputSchema,
  outputSchema: openResponseGraderOutputSchema,
});
