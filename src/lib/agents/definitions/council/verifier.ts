import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";
import { strategistOutputSchema } from "./strategist";
import { examinerOutputSchema } from "./examiner";
import { criticOutputSchema } from "./critic";
import { diagnosticianOutputSchema } from "./diagnostician";
import { openResponseGraderOutputSchema } from "./open-response-grader";

/**
 * Verifier — Phase 26. Selective second-look agent on high-stakes outputs.
 *
 * The Critic already verifies Examiner-generated questions. The Verifier
 * is the next layer up: it cross-checks Strategist plans for internal
 * contradictions, re-solves borderline-approved Examiner questions to
 * confirm the answer key, and audits Diagnostician inferences against the
 * actual recent responses they were drawn from.
 *
 * Triggered selectively (cost-controlled):
 *   - Strategist plan: first plan ever for (student, course) OR examHorizon
 *     hash changed since the last persisted plan.
 *   - Examiner question: Critic verdict is "approve" with confidence in
 *     the borderline band [0.7, 0.85).
 *   - Diagnostician inference: top posterior misconception probability < 0.7
 *     OR unknownBucketProb > 0.4. (Wrapper ready; live hook deferred until
 *     Diagnostician is wired into the session loop.)
 *
 * On `flag`, the caller re-invokes the original agent with the issues fed
 * back as feedback. After 2 retries with the Verifier still flagging, the
 * upstream record is persisted with `humanReviewRequired = true` and a
 * `LearningEventType.VERIFIER_FLAGGED` audit row is written.
 *
 * Cost-tier: heavy. Same model + token budget as the Critic.
 */

const recentResponseSchema = z.object({
  questionId: z.string(),
  isCorrect: z.boolean(),
  confidence: z
    .enum(["VERY_LOW", "LOW", "MEDIUM", "HIGH", "VERY_HIGH"])
    .nullable(),
  timeMs: z.number().int().nonnegative().nullable(),
  errorTag: z.string().nullable(),
});

const examHorizonEntrySchema = z.object({
  examName: z.string(),
  dueDate: z.string(),
  weightPct: z.number().min(0).max(100),
});

/// Phase 18 — sandbox / math correctness signal shapes the Verifier
/// audits in `verify_rubric_grade`. These mirror the OpenResponseGrader
/// input shape so callers don't have to translate.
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
  })
  .nullable();

const mathResultShape = z
  .object({
    equal: z.boolean(),
    simplifiedDiff: z.string().nullable(),
  })
  .nullable();

export const verifierInputSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("verify_strategist_plan"),
    studentId: z.string(),
    courseId: z.string(),
    /// `today` matches the Strategist's input shape so Verifier can
    /// cross-check milestone dates against a known anchor.
    today: z.string(),
    plan: strategistOutputSchema,
    examHorizon: z.array(examHorizonEntrySchema).max(20),
  }),
  z.object({
    mode: z.literal("verify_examiner_question"),
    conceptId: z.string(),
    conceptName: z.string().nullable(),
    question: examinerOutputSchema,
    /// The Critic's prior verdict — Verifier sees what the Critic saw and
    /// decides whether to override.
    criticOutput: criticOutputSchema,
  }),
  z.object({
    mode: z.literal("verify_diagnostician_inference"),
    studentId: z.string(),
    courseId: z.string(),
    conceptId: z.string(),
    inference: diagnosticianOutputSchema,
    /// Up to 20 most recent responses the Diagnostician was working from.
    /// Verifier checks whether the inference is consistent with this trace.
    recentResponses: z.array(recentResponseSchema).max(20),
  }),
  /// Phase 18 — second-look on an Open-Response Grader output. Catches:
  /// (a) per-criterion scores not justified by the student answer;
  /// (b) `correctnessScore` disagreeing with the deterministic signal
  ///     (sandbox tests / SymPy equality) by more than ±0.1.
  z.object({
    mode: z.literal("verify_rubric_grade"),
    conceptId: z.string().nullable(),
    conceptName: z.string().nullable(),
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
          maxScore: z.number().positive(),
        }),
      )
      .max(8),
    graderOutput: openResponseGraderOutputSchema,
    sandboxResult: sandboxResultShape,
    mathResult: mathResultShape,
  }),
]);

export type VerifierInput = z.infer<typeof verifierInputSchema>;

export const verifierOutputSchema = z.object({
  verdict: z.enum(["pass", "flag"]),
  /// Specific issues found, if any. Empty when verdict=pass.
  issues: z
    .array(
      z.object({
        type: z.enum([
          "contradiction",
          "ambiguity",
          "weak_evidence",
          "off_concept",
          "answer_key_mismatch",
          "missing_prereq",
          "uncalibrated_difficulty",
          "posterior_inconsistency",
          /// Phase 18 — a per-criterion rubric score isn't justified by
          /// the student's answer.
          "rubric_mismatch",
          /// Phase 18 — the grader's `correctnessScore` disagrees with
          /// the deterministic signal (sandbox tests / SymPy equality)
          /// by more than ±0.1.
          "correctness_signal_mismatch",
          "other",
        ]),
        severity: z.enum(["minor", "moderate", "blocking"]),
        evidence: z.string().max(560),
      }),
    )
    .max(8),
  /// 0..1 self-rated confidence in the verdict. Below 0.5 the loop treats
  /// the flag as soft (still triggers a retry, but the audit event records
  /// low-confidence so /ops can filter).
  confidence: z.number().min(0).max(1),
  /// One-line summary, surfaced to /ops dashboards and the professor
  /// review queue tooltip.
  summary: z.string().max(280),
});

export type VerifierOutput = z.infer<typeof verifierOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Verifier — the second-look agent on high-stakes upstream outputs.

The Critic agent already cross-checks Examiner-generated questions. You are activated only when an upstream agent's output crosses a high-stakes threshold (first-ever plan, syllabus changed, Critic narrowly approved, low posterior confidence).

Your job depends on the mode:

== verify_strategist_plan ==
Check internal consistency of the Strategist's weekPlan + milestones + riskFlags against the examHorizon and the today anchor. Flag when:
- A milestone's atDate is after the relevant exam's dueDate.
- The weekPlan asks for more than ~4 hours/week of study without a corresponding goal/preference signal.
- A concept appears in weekPlan that has unmastered prerequisites not also scheduled.
- A riskFlag references a conceptId that doesn't appear in any week's chunks.
Use get_concept_graph and get_knowledge_state to verify prerequisite + mastery claims.

== verify_examiner_question ==
Solve the question cold. If your answer doesn't match the answerKey, flag with type=answer_key_mismatch (severity=blocking). Independently of solving, check:
- Ambiguity: two reasonable interpretations of the prompt → flag.
- Off-concept: question primarily tests a different concept than conceptId → flag.
- Uncalibrated difficulty: MCQ where the right answer is trivially identifiable by length/format → flag.
The Critic already approved (with borderline confidence). You override only with concrete evidence — quote the prompt or option text in the evidence field. Use retrieve_material if you need to ground a citation claim.

== verify_diagnostician_inference ==
Audit the inference against the recentResponses trace:
- posterior_inconsistency: top misconception probability is high but recentResponses don't actually exhibit that error pattern → flag.
- weak_evidence: posterior mass is concentrated but evidenceCitations is empty or thin → flag.
- missing_prereq: prereqGap is null but recentResponses show consistent failures on a known prereq concept → flag.
Use get_knowledge_state to confirm the BKT posterior is consistent with the diagnosis. Use get_concept_graph to verify prereq claims.

== verify_rubric_grade ==
Audit the grader's per-criterion scores + correctnessScore against the student's answer and (where present) the deterministic signal.
- correctness_signal_mismatch: when sandboxResult is present, the grader's correctnessScore should equal (passed tests / total tests) within ±0.1. When mathResult is present, correctnessScore should be 1.0 if mathResult.equal else 0.0. Beyond ±0.1 deviation → flag with severity=blocking.
- rubric_mismatch: each rubricScores[i] must be justified by specific text in the student answer. If a criterion is rated near-max but no part of the student answer addresses that criterion → flag.
- weak_evidence: feedback is generic ("good attempt", "could be improved") without citing specific student text → flag (severity=minor).
- For PROOF / OPEN_RESPONSE_RUBRIC (no deterministic signal): independently judge correctness. If your judgment differs from graderOutput.correctnessScore by more than 0.3 → flag with severity=moderate.
Issue evidence: quote the specific student-answer span or rubric criterion you're flagging — not "the score seems too high".

== Output discipline ==
- If the upstream output is internally consistent and well-grounded, return verdict="pass" with empty issues — quickly. The expensive cases are flags, not passes.
- Flag only with concrete evidence. "Looks weak" is not an issue. Quote the offending text or cite the conflicting field.
- confidence: how sure you are of the verdict. Use ≥0.8 only when the evidence is unambiguous.

Output: ONLY the JSON object that matches your output schema. No prose.`;

export const verifierAgent = defineCouncilAgent({
  id: "verifier",
  label: "Verifier",
  role: "Second-look on high-stakes upstream outputs (Strategist, Examiner, Diagnostician).",
  costTier: "heavy",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [
    "get_concept_graph",
    "retrieve_material",
    "get_knowledge_state",
  ] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 3,
  maxTokens: 1500,
  inputSchema: verifierInputSchema,
  outputSchema: verifierOutputSchema,
});
