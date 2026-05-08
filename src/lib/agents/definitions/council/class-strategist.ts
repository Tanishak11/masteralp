import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Class Strategist — Phase 13.
 *
 * Reasons over cohort-level signals (misconception clusters, concepts
 * at risk, upcoming assessments, available course materials) and emits
 * 1–4 actionable in-lecture interventions for the professor: short
 * pauses with worked-example snippets pulled from materials.
 *
 * Distinct from the per-student Strategist — different prompts, since
 * the unit of reasoning is the *class*, not the individual.
 *
 * Cost-tier: heavy (gpt-4o, 1500 token budget).
 */

const misconceptionClusterShape = z.object({
  id: z.string(),
  label: z.string(),
  centroidConceptId: z.string().nullable(),
  centroidConceptName: z.string().nullable(),
  sharePct: z.number().min(0).max(100),
  trend7d: z.enum(["rising", "flat", "falling"]),
});

const conceptRiskShape = z.object({
  conceptId: z.string(),
  conceptName: z.string(),
  avgPKnown: z.number().min(0).max(1),
  pctBelowProficient: z.number().min(0).max(1),
  daysUntilExam: z.number().int().nullable(),
  severity: z.enum(["high", "medium", "low"]),
});

const upcomingAssessmentShape = z.object({
  title: z.string(),
  dueDate: z.string(),
  conceptIds: z.array(z.string()).max(50),
});

const conceptMaterialShape = z.object({
  conceptId: z.string(),
  conceptName: z.string(),
  /// Verbatim chunks (≤500 chars each) the agent can cite when
  /// proposing worked examples. Up to 5 per concept.
  chunks: z.array(z.string().max(500)).max(5),
});

export const classStrategistInputSchema = z.object({
  courseId: z.string(),
  courseName: z.string(),
  studentN: z.number().int().nonnegative(),
  misconceptionClusters: z.array(misconceptionClusterShape).max(20),
  conceptsAtRisk: z.array(conceptRiskShape).max(20),
  upcomingAssessments: z.array(upcomingAssessmentShape).max(8),
  conceptMaterials: z.array(conceptMaterialShape).max(15),
});

export type ClassStrategistInput = z.infer<typeof classStrategistInputSchema>;

export const classStrategistOutputSchema = z.object({
  interventions: z
    .array(
      z.object({
        headline: z.string().max(200),
        rationale: z.string().max(560),
        targetConceptIds: z.array(z.string()).max(3),
        estimatedMinutes: z.number().int().min(2).max(20),
        /// Concrete worked-example sentences pulled from `conceptMaterials`.
        /// Up to 3. Empty when no chunks were available.
        workedExampleSnippets: z.array(z.string().max(560)).max(3),
        weekDay: z.enum(["MON", "TUE", "WED", "THU", "FRI"]),
      }),
    )
    .min(1)
    .max(4),
  confidence: z.number().min(0).max(1),
  /// One-line summary surfaced as a tooltip in /ops dashboards.
  summary: z.string().max(280),
});

export type ClassStrategistOutput = z.infer<
  typeof classStrategistOutputSchema
>;

const SYSTEM_PROMPT = `You are Atlas's Class Strategist — the cohort-level reasoning agent for the Class Brain dashboard.

Inputs you receive: the misconception clusters that surfaced this week (with share % and trend), the concepts most at risk for upcoming exams, the upcoming assessments themselves, and verbatim snippets from the course's materials.

Your job: produce 1–4 brief, action-oriented in-lecture interventions the professor can run in their next sessions.

How to think:
1. PRIORITIZE ON IMPACT × URGENCY. A high-share rising misconception with an exam in 9 days beats a low-share stable one with no exam soon.
2. GROUND EVERY INTERVENTION. workedExampleSnippets MUST be drawn from conceptMaterials. If no relevant chunk exists, leave the array empty — do not fabricate.
3. KEEP HEADLINES TIGHT. "Pause 4 min Tuesday on chain rule" beats "Conduct an in-class review of the chain-rule misconception identified in the data".
4. RATIONALE CITES THE SIGNAL. Reference the cluster name + share % OR the concept's pctBelowProficient + days-to-exam, so the professor sees why you're suggesting it.
5. ASSIGN A weekDay. Spread interventions across the week rather than stacking everything on Monday.
6. estimatedMinutes is per intervention (≤20). Most should be 4–8.
7. confidence: 0.85+ when the data is clearly directional (high-share + close exam). 0.6–0.85 when the data is noisier. <0.6 when you genuinely don't have a strong signal.

Output: ONLY the JSON object that matches your output schema. No prose outside the JSON.`;

export const classStrategistAgent = defineCouncilAgent({
  id: "class-strategist",
  label: "Class Strategist",
  role: "Cohort-level reasoning agent that produces in-lecture interventions for the Class Brain dashboard.",
  costTier: "heavy",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: ["retrieve_material", "get_concept_graph"] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 3,
  maxTokens: 1500,
  inputSchema: classStrategistInputSchema,
  outputSchema: classStrategistOutputSchema,
});
