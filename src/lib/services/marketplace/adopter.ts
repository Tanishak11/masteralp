/**
 * Phase 17 — Marketplace adopter.
 *
 * `adoptListingIntoCourse` clones a frozen listing payload into an
 * adopter's course:
 *   - CONCEPT_GRAPH: find-or-create Concept(courseId, name) for each
 *     exported concept; record export-id → DB-id remap; create
 *     ConceptPrerequisite edges between remapped concepts (skipping
 *     edges that already exist).
 *   - QUESTION_BANK: same concept remap + concept create; then create
 *     a fresh QuestionBank in the adopter's course; clone Question
 *     rows (with answerKey, options, difficulty, etc.); join via
 *     QuestionConcept using the remapped concept ids.
 *
 * Idempotent on (listingId, adoptingCourseId) — calling twice returns
 * the existing adoption row + cloneMetadata. Concept find-or-create
 * is by name only, so an adopter who already has a "Big-O" Concept
 * reuses it instead of duplicating.
 *
 * V1 *intentionally* doesn't propagate publisher edits back into
 * adopters' courses — adoption is a clone, not a live link.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  parseMarketplacePayload,
  type AdoptionResult,
} from "@/lib/types/marketplace";
import type { Prisma } from "@/generated/prisma/client";

export async function adoptListingIntoCourse(args: {
  listingId: string;
  adoptingCourseId: string;
  adopterId: string;
}): Promise<AdoptionResult> {
  // Idempotent shortcut — if already adopted, return the prior result.
  const prior = await db.marketplaceAdoption.findUnique({
    where: {
      listingId_adoptingCourseId: {
        listingId: args.listingId,
        adoptingCourseId: args.adoptingCourseId,
      },
    },
    select: { id: true, cloneMetadata: true },
  });
  if (prior) {
    const meta = (prior.cloneMetadata as PriorCloneMetadata | null) ?? {};
    return {
      adoptionId: prior.id,
      alreadyAdopted: true,
      questionsCopied: meta.questionsCopied ?? 0,
      conceptsRemapped: meta.conceptsRemapped ?? 0,
      conceptsCreated: meta.conceptsCreated ?? 0,
      newQuestionBankId: meta.newQuestionBankId ?? null,
    };
  }

  const listing = await db.marketplaceListing.findUnique({
    where: { id: args.listingId },
    select: { id: true, kind: true, payload: true, isActive: true, title: true },
  });
  if (!listing) throw new Error(`adoptListingIntoCourse: listing ${args.listingId} not found`);
  if (!listing.isActive) {
    throw new Error("Listing has been unpublished");
  }

  const adopting = await db.course.findUnique({
    where: { id: args.adoptingCourseId },
    select: { id: true, professorId: true },
  });
  if (!adopting) throw new Error(`adoptListingIntoCourse: course ${args.adoptingCourseId} not found`);

  const parsed = parseMarketplacePayload(listing.kind, listing.payload);

  let result: AdoptionResult;
  if (parsed.kind === "CONCEPT_GRAPH") {
    result = await cloneConceptGraph({
      adoptingCourseId: args.adoptingCourseId,
      payload: parsed.payload,
    });
  } else {
    result = await cloneQuestionBank({
      adoptingCourseId: args.adoptingCourseId,
      listingTitle: listing.title,
      payload: parsed.payload,
    });
  }

  const adoption = await db.marketplaceAdoption.create({
    data: {
      listingId: args.listingId,
      adoptingCourseId: args.adoptingCourseId,
      adoptedBy: args.adopterId,
      cloneMetadata: {
        questionsCopied: result.questionsCopied,
        conceptsRemapped: result.conceptsRemapped,
        conceptsCreated: result.conceptsCreated,
        newQuestionBankId: result.newQuestionBankId,
      },
    },
    select: { id: true },
  });

  try {
    await db.learningEvent.create({
      data: {
        type: "MARKETPLACE_LISTING_ADOPTED",
        userId: args.adopterId,
        courseId: args.adoptingCourseId,
        payload: {
          listingId: args.listingId,
          adoptingCourseId: args.adoptingCourseId,
          questionsCopied: result.questionsCopied,
          conceptsRemapped: result.conceptsRemapped,
          conceptsCreated: result.conceptsCreated,
        },
      },
    });
  } catch (err) {
    logger.warn("MARKETPLACE_LISTING_ADOPTED event failed", {
      listingId: args.listingId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return { ...result, adoptionId: adoption.id, alreadyAdopted: false };
}

interface PriorCloneMetadata {
  questionsCopied?: number;
  conceptsRemapped?: number;
  conceptsCreated?: number;
  newQuestionBankId?: string | null;
}

// ─── Concept remap (shared by both kinds) ───────────────────────────────

interface ConceptRemap {
  /** export-id → adopter-side Concept.id */
  byExportId: Map<string, string>;
  remappedCount: number;
  createdCount: number;
}

async function buildConceptRemap(
  adoptingCourseId: string,
  exportedConcepts: ReadonlyArray<{ id: string; name: string }>,
): Promise<ConceptRemap> {
  const byExportId = new Map<string, string>();
  let remapped = 0;
  let created = 0;

  // Pull adopter's existing concepts in one shot.
  const existing = await db.concept.findMany({
    where: { courseId: adoptingCourseId },
    select: { id: true, name: true },
  });
  const existingByName = new Map(existing.map((c) => [c.name.toLowerCase(), c.id]));

  for (const ec of exportedConcepts) {
    const key = ec.name.toLowerCase();
    const existingId = existingByName.get(key);
    if (existingId) {
      byExportId.set(ec.id, existingId);
      remapped++;
    } else {
      const newConcept = await db.concept.create({
        data: { courseId: adoptingCourseId, name: ec.name },
        select: { id: true },
      });
      byExportId.set(ec.id, newConcept.id);
      existingByName.set(key, newConcept.id);
      created++;
    }
  }

  return { byExportId, remappedCount: remapped, createdCount: created };
}

// ─── CONCEPT_GRAPH cloner ───────────────────────────────────────────────

async function cloneConceptGraph(args: {
  adoptingCourseId: string;
  payload: import("@/lib/types/marketplace").MarketplaceConceptGraphPayload;
}): Promise<AdoptionResult> {
  const remap = await buildConceptRemap(
    args.adoptingCourseId,
    args.payload.concepts,
  );

  // Create prereq edges that don't already exist.
  let edgesCreated = 0;
  for (const p of args.payload.prerequisites) {
    const dependentId = remap.byExportId.get(p.dependentExportId);
    const prerequisiteId = remap.byExportId.get(p.prereqExportId);
    if (!dependentId || !prerequisiteId) continue;
    const prior = await db.conceptPrerequisite.findFirst({
      where: { dependentId, prerequisiteId },
      select: { id: true },
    });
    if (!prior) {
      await db.conceptPrerequisite.create({
        data: {
          dependentId,
          prerequisiteId,
          source: "imported",
          rationale: `Imported from marketplace listing`,
        },
      });
      edgesCreated++;
    }
  }
  void edgesCreated; // surfaced through cloneMetadata in a future iteration

  return {
    adoptionId: "", // filled by caller
    alreadyAdopted: false,
    questionsCopied: 0,
    conceptsRemapped: remap.remappedCount,
    conceptsCreated: remap.createdCount,
    newQuestionBankId: null,
  };
}

// ─── QUESTION_BANK cloner ──────────────────────────────────────────────

async function cloneQuestionBank(args: {
  adoptingCourseId: string;
  listingTitle: string;
  payload: import("@/lib/types/marketplace").MarketplaceQuestionBankPayload;
}): Promise<AdoptionResult> {
  const remap = await buildConceptRemap(
    args.adoptingCourseId,
    args.payload.concepts,
  );

  const newBank = await db.questionBank.create({
    data: {
      courseId: args.adoptingCourseId,
      name: `${args.payload.questionBankName} (from ${args.payload.sourceCourseCode})`,
    },
    select: { id: true },
  });

  let questionsCopied = 0;
  for (const q of args.payload.questions) {
    const newQuestion = await db.question.create({
      data: {
        type: q.type,
        prompt: q.prompt,
        points: q.points,
        difficulty: q.difficulty,
        explanation: q.explanation ?? undefined,
        options: (q.options ?? undefined) as unknown as Prisma.InputJsonValue | undefined,
        answerKey: (q.answerKey ?? undefined) as unknown as Prisma.InputJsonValue | undefined,
        rubric: q.rubric ?? undefined,
        baselineAnswer: q.baselineAnswer ?? undefined,
        extendedType: q.extendedType ?? undefined,
        sandboxConfig: (q.sandboxConfig ?? undefined) as unknown as Prisma.InputJsonValue | undefined,
      },
      select: { id: true },
    });
    questionsCopied++;

    await db.questionBankEntry.create({
      data: {
        questionBankId: newBank.id,
        questionId: newQuestion.id,
      },
    });

    // Concept joins.
    for (const link of args.payload.qcLinks) {
      if (link.questionExportId !== q.id) continue;
      const conceptId = remap.byExportId.get(link.conceptExportId);
      if (!conceptId) continue;
      await db.questionConcept.create({
        data: { questionId: newQuestion.id, conceptId },
      });
    }
  }

  return {
    adoptionId: "",
    alreadyAdopted: false,
    questionsCopied,
    conceptsRemapped: remap.remappedCount,
    conceptsCreated: remap.createdCount,
    newQuestionBankId: newBank.id,
  };
}
