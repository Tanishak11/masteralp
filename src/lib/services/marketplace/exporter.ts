/**
 * Phase 17 — Marketplace export builders.
 *
 * Pure-deterministic transforms from Prisma rows → frozen payloads.
 * No DB writes, no LLM calls. Used by `publisher.ts` at publish time.
 *
 * Both exporters drop course-local ids (`Concept.id`, `Question.id`)
 * in favor of position-based export ids so listings are portable
 * across deploys + databases.
 */

import { db } from "@/lib/db";
import type {
  ExportedConcept,
  ExportedPrerequisite,
  ExportedQcLink,
  ExportedQuestion,
  MarketplaceConceptGraphPayload,
  MarketplaceQuestionBankPayload,
} from "@/lib/types/marketplace";

const SCHEMA_VERSION = 1;

// ─── QUESTION_BANK exporter ─────────────────────────────────────────────

export async function exportQuestionBankPayload(args: {
  questionBankId: string;
}): Promise<MarketplaceQuestionBankPayload> {
  const bank = await db.questionBank.findUnique({
    where: { id: args.questionBankId },
    select: {
      id: true,
      name: true,
      course: { select: { code: true, title: true } },
      entries: {
        select: {
          question: {
            select: {
              id: true,
              type: true,
              prompt: true,
              points: true,
              difficulty: true,
              explanation: true,
              options: true,
              answerKey: true,
              rubric: true,
              baselineAnswer: true,
              extendedType: true,
              sandboxConfig: true,
              concepts: {
                select: {
                  concept: {
                    select: {
                      id: true,
                      name: true,
                      universalLink: {
                        select: {
                          universalConcept: { select: { slug: true } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!bank) {
    throw new Error(`exportQuestionBankPayload: bank ${args.questionBankId} not found`);
  }

  // Collect distinct concepts referenced by any question, build the
  // position-based id map.
  const conceptIdToExportId = new Map<string, string>();
  const concepts: ExportedConcept[] = [];
  for (const entry of bank.entries) {
    for (const qc of entry.question.concepts) {
      if (conceptIdToExportId.has(qc.concept.id)) continue;
      const exportId = `c${concepts.length + 1}`;
      conceptIdToExportId.set(qc.concept.id, exportId);
      concepts.push({
        id: exportId,
        name: qc.concept.name,
        universalSlug: qc.concept.universalLink?.universalConcept.slug ?? null,
      });
    }
  }

  const questions: ExportedQuestion[] = [];
  const qcLinks: ExportedQcLink[] = [];
  for (const entry of bank.entries) {
    const q = entry.question;
    const exportId = `q${questions.length + 1}`;
    questions.push({
      id: exportId,
      type: q.type,
      prompt: q.prompt,
      points: q.points,
      difficulty: q.difficulty,
      explanation: q.explanation,
      options: Array.isArray(q.options)
        ? (q.options as unknown as string[])
        : null,
      answerKey: q.answerKey ?? null,
      rubric: q.rubric,
      baselineAnswer: q.baselineAnswer,
      extendedType: q.extendedType ?? null,
      sandboxConfig: q.sandboxConfig ?? null,
    });
    for (const qc of q.concepts) {
      const conceptExportId = conceptIdToExportId.get(qc.concept.id);
      if (conceptExportId) {
        qcLinks.push({ questionExportId: exportId, conceptExportId });
      }
    }
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    sourceCourseTitle: bank.course.title,
    sourceCourseCode: bank.course.code,
    questionBankName: bank.name,
    concepts,
    questions,
    qcLinks,
  };
}

// ─── CONCEPT_GRAPH exporter ─────────────────────────────────────────────

export async function exportConceptGraphPayload(args: {
  courseId: string;
}): Promise<MarketplaceConceptGraphPayload> {
  const course = await db.course.findUnique({
    where: { id: args.courseId },
    select: {
      code: true,
      title: true,
      concepts: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          name: true,
          universalLink: {
            select: { universalConcept: { select: { slug: true } } },
          },
          prerequisites: {
            select: { prerequisiteId: true },
          },
        },
      },
    },
  });
  if (!course) {
    throw new Error(`exportConceptGraphPayload: course ${args.courseId} not found`);
  }

  const conceptIdToExportId = new Map<string, string>();
  const concepts: ExportedConcept[] = course.concepts.map((c, i) => {
    const exportId = `c${i + 1}`;
    conceptIdToExportId.set(c.id, exportId);
    return {
      id: exportId,
      name: c.name,
      universalSlug: c.universalLink?.universalConcept.slug ?? null,
    };
  });

  const prerequisites: ExportedPrerequisite[] = [];
  for (const c of course.concepts) {
    const dependentExportId = conceptIdToExportId.get(c.id);
    if (!dependentExportId) continue;
    for (const p of c.prerequisites) {
      const prereqExportId = conceptIdToExportId.get(p.prerequisiteId);
      if (prereqExportId) {
        prerequisites.push({ prereqExportId, dependentExportId });
      }
    }
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    sourceCourseTitle: course.title,
    sourceCourseCode: course.code,
    concepts,
    prerequisites,
  };
}
