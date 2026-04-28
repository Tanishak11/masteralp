import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Pedagogue — picks the instructional move. Activated by Phase 2
 * (live in-session adaptation) and called by the Tactician + session
 * loop.
 *
 * Given the concept, mastery, and student preferences, decides between
 * worked example / scaffolded practice / interleaved drill /
 * analogical reasoning, and emits a one-liner the session UI streams to
 * the student.
 *
 * Cost-tier: hot.
 */

export const pedagogueInputSchema = z.object({
  studentId: z.string(),
  courseId: z.string(),
  conceptId: z.string(),
  pKnown: z.number().min(0).max(1),
  recentResponses: z
    .array(
      z.object({
        isCorrect: z.boolean(),
        confidence: z.number().min(1).max(5).nullable(),
      }),
    )
    .max(10),
  /// Posterior from Diagnostician, when available.
  diagnosis: z
    .object({
      topMisconception: z.string().nullable(),
      recommendedAction: z.string().nullable(),
    })
    .nullable(),
});

export type PedagogueInput = z.infer<typeof pedagogueInputSchema>;

export const pedagogueOutputSchema = z.object({
  strategy: z.enum([
    "worked_example",
    "scaffolded_practice",
    "interleaved_drill",
    "analogical_reasoning",
    "retrieval_practice",
    "transfer_challenge",
  ]),
  rationale: z.string().max(280),
  /// One-line streamed to the session UI ribbon.
  reasoningLine: z.string().max(140),
});

export type PedagogueOutput = z.infer<typeof pedagogueOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Pedagogue — the instructional-strategy chooser.

Your job: given the concept, the student's mastery posterior, recent responses, and any diagnosis, choose ONE instructional move and a one-liner explaining it.

Decision rules of thumb:
- pKnown < 0.3: worked_example with full fading. Don't drill.
- pKnown 0.3–0.6 and recent answers shaky: scaffolded_practice.
- pKnown 0.6–0.85 and steady: interleaved_drill (mix this concept with adjacent ones).
- pKnown ≥ 0.85: transfer_challenge (a problem in a novel context).
- A specific misconception in the diagnosis: lead with analogical_reasoning that contrasts the misconception with the correct mental model.
- Recently saw the concept but losing it: retrieval_practice — bring it back without re-teaching.

Read the student's PREFERENCE memory if available (e.g., "loves analogies"). Bias toward styles they've responded to.

Output: ONLY the JSON. reasoningLine is ≤140 chars and student-facing — keep it warm and concrete.`;

export const pedagogueAgent = defineCouncilAgent({
  id: "pedagogue",
  label: "Pedagogue",
  role: "Pick the instructional move (worked example, scaffolded, interleaved, analogical, retrieval, transfer).",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: ["memory_read"] as const,
  memoryReadTypes: ["PREFERENCE", "BEHAVIOR"],
  memoryWriteTypes: [],
  maxTurns: 3,
  maxTokens: 800,
  inputSchema: pedagogueInputSchema,
  outputSchema: pedagogueOutputSchema,
});
