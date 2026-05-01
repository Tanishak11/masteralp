/**
 * Phase 17 — Marketplace shared types + payload schemas.
 *
 * `MarketplaceListing.payload` is denormalized at publish time so
 * listings stay browseable even after the source course mutates. We
 * Zod-validate on publish (rejects malformed exports) and on adopt
 * (defends against payload schema drift across deploys).
 *
 * Two payload kinds:
 *   - `QUESTION_BANK`  → questions[] + concepts[] + qcLinks[]
 *   - `CONCEPT_GRAPH`  → concepts[] + prerequisites[]
 *
 * The `conceptName` is the join key on adopt — we find-or-create
 * Concepts in the adopter's course by `(courseId, name)`. That keeps
 * adoption portable across institutions that name the same concept
 * differently (the adopter renames after import, if needed).
 */

import { z } from "zod/v4";

// ─── Common ─────────────────────────────────────────────────────────────

const exportedConceptSchema = z.object({
  /** Stable position-based id within the export. Lets `qcLinks` /
   *  `prerequisites` reference concepts without leaking the source
   *  course's actual `Concept.id`s. */
  id: z.string(),
  name: z.string().min(1),
  /** Source course's pgvector-clustered universal slug, if linked.
   *  Recorded for debugging only — never trusted on adopt. */
  universalSlug: z.string().nullable().optional(),
});
export type ExportedConcept = z.infer<typeof exportedConceptSchema>;

// ─── QUESTION_BANK payload ──────────────────────────────────────────────

const exportedQuestionSchema = z.object({
  /** Position-based id within the export. */
  id: z.string(),
  /** Maps to Question.type enum. */
  type: z.enum([
    "MULTIPLE_CHOICE",
    "MULTIPLE_SELECT",
    "TRUE_FALSE",
    "SHORT_ANSWER",
    "LONG_ANSWER",
  ]),
  prompt: z.string().min(1),
  points: z.number().min(0).default(1),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("MEDIUM"),
  explanation: z.string().nullable().optional(),
  /** MCQ: ["opt1", "opt2", ...]; null otherwise. */
  options: z.array(z.string()).nullable().optional(),
  /** MCQ: { correctIndex: 0 }; ShortAnswer: { text: "..." }; etc. */
  answerKey: z.unknown().nullable().optional(),
  rubric: z.string().nullable().optional(),
  baselineAnswer: z.string().nullable().optional(),
  /** Phase 18 — extended question types (CODE, MATH_DERIVATION, ...). */
  extendedType: z
    .enum(["CODE", "MATH_DERIVATION", "PROOF", "OPEN_RESPONSE_RUBRIC"])
    .nullable()
    .optional(),
  sandboxConfig: z.unknown().nullable().optional(),
});
export type ExportedQuestion = z.infer<typeof exportedQuestionSchema>;

const exportedQcLinkSchema = z.object({
  questionExportId: z.string(),
  conceptExportId: z.string(),
});
export type ExportedQcLink = z.infer<typeof exportedQcLinkSchema>;

export const marketplaceQuestionBankPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  sourceCourseTitle: z.string(),
  sourceCourseCode: z.string(),
  questionBankName: z.string(),
  concepts: z.array(exportedConceptSchema),
  questions: z.array(exportedQuestionSchema),
  qcLinks: z.array(exportedQcLinkSchema),
});
export type MarketplaceQuestionBankPayload = z.infer<
  typeof marketplaceQuestionBankPayloadSchema
>;

// ─── CONCEPT_GRAPH payload ─────────────────────────────────────────────

const exportedPrerequisiteSchema = z.object({
  /** Position-based id of the prereq concept. */
  prereqExportId: z.string(),
  /** Position-based id of the dependent concept. */
  dependentExportId: z.string(),
});
export type ExportedPrerequisite = z.infer<typeof exportedPrerequisiteSchema>;

export const marketplaceConceptGraphPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  sourceCourseTitle: z.string(),
  sourceCourseCode: z.string(),
  concepts: z.array(exportedConceptSchema),
  prerequisites: z.array(exportedPrerequisiteSchema),
});
export type MarketplaceConceptGraphPayload = z.infer<
  typeof marketplaceConceptGraphPayloadSchema
>;

// ─── Discriminated payload union (for runtime narrowing on adopt) ──────

export type MarketplacePayload =
  | { kind: "QUESTION_BANK"; payload: MarketplaceQuestionBankPayload }
  | { kind: "CONCEPT_GRAPH"; payload: MarketplaceConceptGraphPayload };

/**
 * Parse a stored `MarketplaceListing.payload` JSON blob into the
 * discriminated union, with runtime validation. Throws on malformed
 * input — caller decides how to surface to the UI.
 */
export function parseMarketplacePayload(
  kind: "QUESTION_BANK" | "CONCEPT_GRAPH",
  raw: unknown,
): MarketplacePayload {
  if (kind === "QUESTION_BANK") {
    return {
      kind,
      payload: marketplaceQuestionBankPayloadSchema.parse(raw),
    };
  }
  return {
    kind,
    payload: marketplaceConceptGraphPayloadSchema.parse(raw),
  };
}

// ─── Adoption result ────────────────────────────────────────────────────

export interface AdoptionResult {
  adoptionId: string;
  /** True when an existing adoption row was returned (idempotent path). */
  alreadyAdopted: boolean;
  questionsCopied: number;
  conceptsRemapped: number;
  conceptsCreated: number;
  /** New QuestionBank.id if QUESTION_BANK kind; null otherwise. */
  newQuestionBankId: string | null;
}

// ─── Listing browse view (UI-facing) ───────────────────────────────────

export interface MarketplaceListingView {
  id: string;
  kind: "QUESTION_BANK" | "CONCEPT_GRAPH";
  title: string;
  description: string | null;
  tags: string[];
  publishedAt: string;
  publisherName: string;
  publisherUniversity: string | null;
  sourceCourseCode: string;
  sourceCourseTitle: string;
  adoptionCount: number;
  /** Quick stats for browse cards. */
  stats: {
    questionCount?: number;
    conceptCount?: number;
    prerequisiteCount?: number;
  };
}
