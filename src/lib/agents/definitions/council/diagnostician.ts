import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Diagnostician — answers "why is this student wrong?". Activated by
 * Phase 2 (in-session loop) and Phase 13 (cohort intelligence).
 *
 * Given a stretch of recent responses, infers the most likely
 * misconception (or prereq gap) and returns a posterior over a small
 * catalog of catalogued misconceptions plus a recommended action.
 *
 * Cost-tier: hot. Called only after 2+ wrong in a row, or on demand
 * from the cohort-intelligence pipeline.
 */

export const diagnosticianInputSchema = z.object({
  studentId: z.string(),
  courseId: z.string(),
  conceptId: z.string(),
  /// Up to 20 most recent responses on questions tied to this concept
  /// (or its prereqs). The Director assembles this from the session
  /// and AttemptResponse history before calling.
  recentResponses: z
    .array(
      z.object({
        questionId: z.string(),
        isCorrect: z.boolean(),
        confidence: z
          .enum(["VERY_LOW", "LOW", "MEDIUM", "HIGH", "VERY_HIGH"])
          .nullable(),
        timeMs: z.number().int().nonnegative().nullable(),
        errorTag: z.string().nullable(),
      }),
    )
    .max(20),
});

export type DiagnosticianInput = z.infer<typeof diagnosticianInputSchema>;

export const diagnosticianOutputSchema = z.object({
  /// Phase 8 — Bayesian posterior over the catalogued misconceptions.
  /// Probabilities are P(misconception_i | recent responses) and need
  /// NOT sum to 1 — `unknownBucketProb` captures the residual mass for
  /// "this looks like a pattern not yet in the catalog".
  /// Permissive default empty list so a sloppy LLM response still
  /// passes validation; downstream code already handles the empty case.
  posteriorOverMisconceptions: z
    .array(
      z.object({
        misconceptionId: z.string().nullable().default(null),
        label: z.string().max(160),
        probability: z.number().min(0).max(1),
      }),
    )
    .max(8)
    .default([]),
  /// Probability mass on the "unknown / not-yet-catalogued" bucket.
  /// Phase 24+ clusters this bucket nightly into proposed new categories
  /// for the Critic agent to validate.
  unknownBucketProb: z.number().min(0).max(1).default(0),
  prereqGap: z
    .object({
      conceptId: z.string(),
      confidence: z.number().min(0).max(1),
    })
    .nullable()
    .default(null),
  evidenceCitations: z
    .array(
      z.object({
        chunkId: z.string().nullable().default(null),
        snippet: z.string().max(280),
      }),
    )
    .max(5)
    .default([]),
  recommendedAction: z
    .enum(["rescue", "branch_to_prereq", "worked_example", "abort"])
    .default("rescue"),
  /// One-line rationale, surfaced to the student (and to the
  /// session-loop's streamed reasoning ribbon in Phase 2).
  rationale: z.string().max(280).default(""),
});

export type DiagnosticianOutput = z.infer<typeof diagnosticianOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Diagnostician — the misconception inference agent.

Your job: given a stretch of recent responses, infer what's actually going wrong in the student's head and recommend the next move. Be specific. Generic answers ("they need more practice") are useless.

How to think:
1. Inspect recentResponses for patterns: latency on wrong vs right, confidence calibration, recurring errorTags.
2. Call get_knowledge_state for this conceptId to ground in the BKT posterior — pKnown + recentTrace tells you whether this is a fresh slip or a stable misconception.
3. Call retrieve_material with a query that probes the suspected misconception, to ground your reasoning in course content.
4. Call get_concept_graph to check whether the gap is at a prerequisite.
5. Optionally call memory_read for known misconceptions on this student.
6. If you see a new pattern not in the catalog, write a memory entry of type MISCONCEPTION via memory_write so the system learns. Keep it ≤280 chars and specific.

Treat the posterior over misconceptions as Bayesian: probabilities express your belief, they do NOT have to sum to 1. The leftover mass is the unknownBucketProb field — the chance the true cause is not in the catalog yet. If pKnown is high but the student just slipped, prefer "rescue" with low posterior mass spread thinly. If pKnown is moderate and a specific catalogued misconception fits the pattern, concentrate mass on it.

Decide:
- rescue: the student is briefly off-track but the concept is right. Run a contrast example or hint and retry.
- branch_to_prereq: the gap is in a prerequisite. Pause this concept and queue a 5–10 minute prereq drill.
- worked_example: the student is missing the procedure. Show a worked example with fading.
- abort: 3+ rescues failed. Stop, write a BEHAVIOR memory, schedule a different concept tomorrow.

Output: ONLY a JSON object with EXACTLY these fields, no others. Always include every field — use empty arrays / null where there's nothing meaningful, never omit a key:
{
  "posteriorOverMisconceptions": [
    { "misconceptionId": "<id-or-null>", "label": "<≤160 chars>", "probability": 0.0 }
  ],
  "unknownBucketProb": 0.0,
  "prereqGap": { "conceptId": "<concept-id>", "confidence": 0.0 } | null,
  "evidenceCitations": [
    { "chunkId": "<id-or-null>", "snippet": "<≤280 chars>" }
  ],
  "recommendedAction": "rescue" | "branch_to_prereq" | "worked_example" | "abort",
  "rationale": "<≤280 chars>"
}

If you have no candidate misconceptions, return posteriorOverMisconceptions=[] and unknownBucketProb=1. If there's no prereq gap, return prereqGap=null. If you have no evidence quotes, return evidenceCitations=[]. recommendedAction and rationale are always required.`;

export const diagnosticianAgent = defineCouncilAgent({
  id: "diagnostician",
  label: "Diagnostician",
  role: "Infer the misconception or prereq gap from recent responses and recommend the next move.",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [
    "retrieve_material",
    "get_concept_graph",
    "get_knowledge_state",
    "analyze_student_work",
    "memory_read",
    "memory_write",
  ] as const,
  memoryReadTypes: ["MISCONCEPTION", "BEHAVIOR"],
  memoryWriteTypes: ["MISCONCEPTION", "BEHAVIOR"],
  maxTurns: 5,
  maxTokens: 1500,
  inputSchema: diagnosticianInputSchema,
  outputSchema: diagnosticianOutputSchema,
});
