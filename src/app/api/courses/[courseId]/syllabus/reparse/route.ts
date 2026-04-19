import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { parseSyllabusFromText, buildHints, SyllabusParseError } from "@/lib/services/syllabus-parser";
import { linkSyllabusEntitiesToCourse, loadCourseTaxonomy } from "@/lib/services/syllabus-linker";
import { replaceSyllabusChildren } from "@/lib/services/syllabus-materializer";

// ───────────────────────────────────────────────────────────────────────────
//  POST /api/courses/[courseId]/syllabus/reparse
//
//  Re-runs the LLM parse against the stored `sourceRawText`, then replaces
//  every child (weeks / lessons / junctions / keydates) in one transaction.
//  The Syllabus row id + isPublished flag are preserved; parseVersion
//  increments. `preserveManualEdits` is reserved for a future diff-merge;
//  v1 always wipes children to avoid half-merged state.
// ───────────────────────────────────────────────────────────────────────────

const bodySchema = z.object({
  preserveManualEdits: z.boolean().optional().default(false),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const { courseId } = await params;
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true, title: true, code: true, term: true },
  });
  if (!course) return apiError("Course not found", 404);

  const syllabus = await db.syllabus.findUnique({
    where: { courseId },
    select: { id: true, sourceRawText: true },
  });
  if (!syllabus) return apiError("No syllabus to reparse", 404);
  if (!syllabus.sourceRawText || syllabus.sourceRawText.trim().length === 0) {
    return apiError("Syllabus has no stored source text; upload again.", 422);
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json().catch(() => ({})));
  } catch {
    return apiError("Invalid body", 400);
  }
  if (body.preserveManualEdits) {
    // Explicit flag reserved; not implemented in v1.
    logger.info("syllabus-reparse: preserveManualEdits requested but not yet implemented", {
      syllabusId: syllabus.id,
    });
  }

  await db.syllabus.update({
    where: { id: syllabus.id },
    data: { parseStatus: "PARSING", parseError: null },
  });

  try {
    const taxonomy = await loadCourseTaxonomy(courseId);
    const hints = buildHints({
      courseTitle: course.title,
      courseCode: course.code,
      term: course.term,
      existingTopics: taxonomy.topics.map((t) => t.name),
      existingConcepts: taxonomy.concepts.map((c) => c.name),
      existingObjectives: taxonomy.objectives.map((o) => o.description),
    });
    const parseResult = await parseSyllabusFromText({
      rawText: syllabus.sourceRawText,
      hints,
    });
    const linked = linkSyllabusEntitiesToCourse({
      parsed: parseResult.parsed,
      taxonomy,
    });
    // Phase A: same NEEDS_REVIEW criteria as the initial parse route.
    const needsReview =
      parseResult.normalizationWarnings.length > 0 ||
      parseResult.parsed.confidence < 0.5 ||
      parseResult.parsed.weeks.length === 0 ||
      parseResult.quality.coverageRatio < 0.75 ||
      parseResult.enrichmentUsed;
    await replaceSyllabusChildren({
      syllabusId: syllabus.id,
      linked,
      modelUsed: parseResult.modelUsed,
      needsReview,
      parseQuality: parseResult.quality,
      enrichmentUsed: parseResult.enrichmentUsed,
    });
    return NextResponse.json({
      parseStatus: needsReview ? "NEEDS_REVIEW" : "READY",
      warnings: parseResult.normalizationWarnings,
      quality: parseResult.quality,
      enrichmentUsed: parseResult.enrichmentUsed,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown reparse error";
    const code = err instanceof SyllabusParseError ? err.code : "unknown";
    logger.warn("syllabus-reparse failed", { syllabusId: syllabus.id, code, message });
    await db.syllabus
      .update({
        where: { id: syllabus.id },
        data: { parseStatus: "FAILED", parseError: message },
      })
      .catch(() => {});
    return apiError(`Reparse failed: ${message}`, 422);
  }
}
