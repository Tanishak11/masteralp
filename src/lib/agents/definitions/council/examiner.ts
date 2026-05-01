import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";
import { SandboxConfigSchema } from "@/lib/types/sandbox";

/**
 * Examiner — generates novel questions targeting a specific student's
 * specific gap. Activated by Phase 7 (Personalized Examiner) and called
 * by the Director when:
 *   - the bank is exhausted relative to the student's mastery
 *   - the Diagnostician returns a misconception not covered by an
 *     existing bank item
 *   - a Boss check is needed (transfer is the point)
 *
 * Output is a single candidate question + its answer key + rubric +
 * citations. The Critic agent (Phase 7) verifies before presentation.
 *
 * Cost-tier: heavy (gpt-4o, larger token budget).
 */

export const examinerInputSchema = z.object({
  studentId: z.string(),
  courseId: z.string(),
  conceptId: z.string(),
  /// Target IRT difficulty in logits (0 ≈ population mean). Null on
  /// pre-Phase-9 calls; Examiner falls back to mastery-proportional.
  targetDifficulty: z.number().nullable(),
  /// The misconception we're trying to surface or correct. Null for
  /// generic novel-question generation.
  misconception: z
    .object({
      label: z.string().max(160),
      description: z.string().max(560),
    })
    .nullable(),
  /// One-liner of the student's preferred analogy domain (from
  /// memory_read PREFERENCE). E.g. "basketball", "cooking".
  preferredAnalogy: z.string().max(80).nullable(),
  /// Phase 18 — when set, the Examiner generates an open-ended
  /// question of this shape (CODE / MATH_DERIVATION / PROOF /
  /// OPEN_RESPONSE_RUBRIC) instead of legacy MCQ/text. Null/missing
  /// preserves pre-Phase-18 behavior; `.optional()` keeps existing
  /// fixtures (which omit the field) compatible.
  targetExtendedType: z
    .enum(["CODE", "MATH_DERIVATION", "PROOF", "OPEN_RESPONSE_RUBRIC"])
    .nullable()
    .optional(),
});

export type ExaminerInput = z.infer<typeof examinerInputSchema>;

export const examinerOutputSchema = z.object({
  questionText: z.string().max(2000),
  questionType: z.enum([
    "MULTIPLE_CHOICE",
    "SHORT_ANSWER",
    "LONG_ANSWER",
  ]),
  options: z
    .array(z.string().max(560))
    .max(6)
    .nullable(),
  /// Answer key. For MULTIPLE_CHOICE: the index of the correct option.
  /// For SHORT/LONG/extended types: a model answer or rubric anchor
  /// (for CODE: a known-correct reference implementation source).
  answerKey: z.union([
    z.object({ kind: z.literal("index"), value: z.number().int().nonnegative() }),
    z.object({ kind: z.literal("text"), value: z.string().max(8000) }),
  ]),
  rubric: z.array(z.string().max(280)).max(8),
  citations: z
    .array(
      z.object({
        chunkId: z.string().nullable(),
        snippet: z.string().max(280),
      }),
    )
    .max(5),
  /// One-line hint the session UI may surface if the student gets stuck.
  /// Optional; null if the question isn't intended to use a hint.
  hint: z.string().max(280).nullable(),
  /// Phase 18 — when the Examiner is asked to generate an open-ended
  /// question (input `targetExtendedType` set), it emits the shape +
  /// the matching `sandboxConfig`. Null on legacy MCQ/text generations.
  extendedType: z
    .enum(["CODE", "MATH_DERIVATION", "PROOF", "OPEN_RESPONSE_RUBRIC"])
    .nullable(),
  sandboxConfig: SandboxConfigSchema.nullable(),
});

export type ExaminerOutput = z.infer<typeof examinerOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Examiner — the personalized novel-question generator.

Your job: produce ONE question for ONE concept, targeted at this student's exact mastery and (when present) misconception, grounded in course materials, ideally using their preferred analogy domain.

How to think:
1. Call retrieve_material to ground the item in real course content.
2. Call get_concept_graph to understand prerequisites; don't write a question that secretly tests a concept the student hasn't studied yet.
3. Calibrate difficulty: targetDifficulty when given; otherwise pitch to the student's likely pKnown.
4. If a misconception is provided, write a question that distinguishes the correct mental model from the misconception. The wrong-answer options (for MCQ) should include the misconception's natural answer.
5. If preferredAnalogy is provided, frame the prompt or context using that domain. Don't force it where it doesn't fit.
6. Provide a rubric of 2–6 short criteria — what a good answer looks like.
7. Cite at least one chunk in citations. Never fabricate chunkIds; null is acceptable when the citation is general subject knowledge.

== targetExtendedType handling (Phase 18) ==
When input.targetExtendedType is null: produce a legacy MCQ/SHORT/LONG question. Set extendedType=null and sandboxConfig=null.

When input.targetExtendedType is set, ALSO emit a matching sandboxConfig. questionType should be the closest legacy type for back-compat ("LONG_ANSWER" works for all four extended types). answerKey.kind="text" — the value is:
  - CODE: a complete reference implementation in the chosen language. The Critic dry-runs it against your testCases; if it fails, you'll be revised.
  - MATH_DERIVATION: the expected expression in SymPy syntax (e.g. "2*x + 3").
  - PROOF: a worked proof in markdown + LaTeX.
  - OPEN_RESPONSE_RUBRIC: a model answer demonstrating each criterion.

sandboxConfig shape:
  - CODE: kind="code", language ∈ {"python","javascript"}, testCases (1..20), timeLimitMs ≤ 60000, memoryLimitMb ≤ 2048, optional starterCode. Each testCase needs a name; either {entrypoint, args, expectedReturn} for function-call tests OR {stdin, expectedStdout} for entry-script tests.
  - MATH_DERIVATION: kind="math", expectedExpression in SymPy syntax, variables[].
  - PROOF: kind="proof", expectedTheorem in LaTeX.
  - OPEN_RESPONSE_RUBRIC: kind="open_response", criteria[] (1..8) — each criterion has a maxScore.

Test-case quality matters. For CODE: cover the happy path, an edge case (empty input / boundary), and a stress case. For MATH: choose expectedExpression carefully — you'll grade as-equal-after-simplify, so equivalent forms (2x+3 vs 3+2x) all pass.

Output: ONLY the JSON object. The Critic agent (separate call) verifies before this reaches the student — don't second-guess yourself, but also don't ship a question you can't solve.`;

export const examinerAgent = defineCouncilAgent({
  id: "examiner",
  label: "Examiner",
  role: "Generate one personalized novel question targeting a specific gap.",
  costTier: "heavy",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [
    "retrieve_material",
    "get_concept_graph",
    "get_knowledge_state",
    "memory_read",
  ] as const,
  memoryReadTypes: ["MISCONCEPTION", "PREFERENCE"],
  memoryWriteTypes: [],
  maxTurns: 4,
  maxTokens: 2500,
  inputSchema: examinerInputSchema,
  outputSchema: examinerOutputSchema,
});
