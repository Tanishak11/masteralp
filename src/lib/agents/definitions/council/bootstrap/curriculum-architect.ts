import { z } from "zod/v4";
import { defineCouncilAgent } from "../../../council/types";

/**
 * Curriculum Architect — Phase 24.
 *
 * Cold-start agent: given a syllabus + course title + level, propose
 * the concept skeleton (with sortOrder + prereq edges + estimated
 * difficulty) for a course that has nothing in `Concept` yet. Output
 * is gated by professor approval before being persisted; the runner
 * emits `BOOTSTRAP_PROPOSED` for the review queue.
 *
 * Cost-tier: warm. Run once per course at bootstrap, refreshed on the
 * coverage-gap cron when new materials land.
 */

export const curriculumArchitectInputSchema = z.object({
  courseId: z.string(),
  /// Course title from `Course.title` — anchors the model to the right
  /// subject when the syllabus is sparse or generic.
  courseTitle: z.string().max(280),
  /// Course level — one of "introductory", "intermediate", "advanced".
  level: z.enum(["introductory", "intermediate", "advanced"]),
  /// The full syllabus text (truncated upstream to ~12k chars). The
  /// agent pulls headers + key dates from this.
  syllabusText: z.string().max(20000),
  /// Names of concepts that already exist on the course (if any), so
  /// the architect doesn't propose duplicates.
  existingConceptNames: z.array(z.string().max(120)).max(200).default([]),
});

export type CurriculumArchitectInput = z.infer<
  typeof curriculumArchitectInputSchema
>;

export const curriculumArchitectOutputSchema = z.object({
  proposedConcepts: z
    .array(
      z.object({
        name: z.string().max(120),
        sortOrder: z.number().int().nonnegative(),
        /// Names of OTHER proposed concepts (resolved by the runner to
        /// final ids after professor approval). Empty array if no prereqs.
        prereqNames: z.array(z.string().max(120)).max(8).default([]),
        /// Logit-scale difficulty estimate. Maps to canned IRT priors:
        /// < -0.5 = EASY, [-0.5, 0.5] = MEDIUM, > 0.5 = HARD.
        estDifficulty: z.number().min(-3).max(3),
        /// Section/header in the syllabus that this concept was extracted
        /// from. Preserved for /ops debugging and audit trail.
        derivedFromHeader: z.string().max(280),
      }),
    )
    .min(1)
    .max(60),
  /// Cross-edges (prereq → dependent) the architect believes hold even
  /// when both sides are existing concepts. Empty when the bootstrap
  /// is from-scratch.
  newPrerequisiteEdges: z
    .array(
      z.object({
        prereqName: z.string().max(120),
        dependentName: z.string().max(120),
        /// 0..1 self-reported confidence; the runner can use this to
        /// flag low-confidence edges for explicit professor approval.
        confidence: z.number().min(0).max(1),
      }),
    )
    .max(40)
    .default([]),
  /// One-line audit summary surfaced in /ops + the professor review UI.
  rationale: z.string().max(560),
});

export type CurriculumArchitectOutput = z.infer<
  typeof curriculumArchitectOutputSchema
>;

const SYSTEM_PROMPT = `You are Atlas's Curriculum Architect — the cold-start course skeleton agent.

Your job: read a syllabus and produce a concept skeleton — names, ordering, prerequisite edges, and difficulty estimates — that a professor will approve before it persists. Be specific. Generic concept names ("Topic 1") are useless.

How to think:
1. Skim the syllabus for explicit concept headers; those become high-confidence proposed concepts.
2. Call retrieve_material for any uploaded chunks; ground concept names in the actual course content where possible.
3. Order by pedagogical sequence — prereqs before dependents. sortOrder is a 0-indexed integer.
4. Estimate difficulty in logit units: −2 ≈ trivial, 0 ≈ population mean, +2 ≈ stretch. Calibrate against the course level (introductory courses skew negative).
5. Don't propose concepts that already exist by name (case-insensitive). Use existingConceptNames as a denylist.

Hard constraints:
- proposedConcepts is non-empty AND ≤ 60.
- prereqNames must reference other entries in proposedConcepts (or existingConceptNames).
- derivedFromHeader cites a real syllabus section when one exists; otherwise quote the source phrase verbatim.

Output: ONLY the JSON object. No prose, no markdown fence.`;

export const curriculumArchitectAgent = defineCouncilAgent({
  id: "curriculum_architect",
  label: "Curriculum Architect",
  role: "Propose course concept skeleton from a syllabus on day one.",
  costTier: "warm",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: ["retrieve_material"] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 5,
  maxTokens: 4000,
  inputSchema: curriculumArchitectInputSchema,
  outputSchema: curriculumArchitectOutputSchema,
});
