import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";

// ───────────────────────────────────────────────────────────────────────────
//  GET /api/courses/[courseId]/deliverables/[keyDateId]
//
//  Full details for a single graded SyllabusKeyDate, enriched with the
//  calling student's current mastery on each linked concept. Used by the
//  Deliverable study page to render spec + rubric + per-concept mastery
//  bars + the "Start study session" CTA.
// ───────────────────────────────────────────────────────────────────────────

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; keyDateId: string }> }
) {
  const { courseId, keyDateId } = await params;
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  // Enrolled-or-owner access check.
  const [enrollment, ownsCourse] = await Promise.all([
    db.enrollment.findFirst({ where: { courseId, studentId: userId }, select: { id: true } }),
    db.course.findFirst({ where: { id: courseId, professorId: userId }, select: { id: true } }),
  ]);
  if (!enrollment && !ownsCourse) return apiError("Course not found", 404);

  const keyDate = await db.syllabusKeyDate.findFirst({
    where: {
      id: keyDateId,
      syllabus: { courseId, isPublished: true },
      isGraded: true,
    },
    include: {
      topics: { include: { topic: true } },
      concepts: { include: { concept: true } },
      assessment: { select: { id: true, title: true } },
      syllabus: { select: { id: true, title: true, gradeBreakdown: true } },
    },
  });
  if (!keyDate) return apiError("Deliverable not found", 404);

  // Mastery enrichment is student-specific — skip when the professor is
  // previewing via ownsCourse and they're not also the student.
  const conceptIds = keyDate.concepts
    .map((c) => c.conceptId)
    .filter((id): id is string => id !== null);
  const masteryRows =
    enrollment && conceptIds.length > 0
      ? await db.conceptMastery.findMany({
          where: { studentId: userId, conceptId: { in: conceptIds } },
          select: { conceptId: true, score: true, level: true, hasMisconceptions: true },
        })
      : [];
  const masteryByConcept = new Map(masteryRows.map((m) => [m.conceptId, m]));

  const enrichedConcepts = keyDate.concepts.map((c) => ({
    id: c.id,
    conceptId: c.conceptId,
    extractedName: c.extractedName,
    linkSource: c.linkSource,
    concept: c.concept,
    mastery: c.conceptId ? masteryByConcept.get(c.conceptId) ?? null : null,
  }));

  return NextResponse.json({
    deliverable: {
      id: keyDate.id,
      type: keyDate.type,
      title: keyDate.title,
      description: keyDate.description,
      date: keyDate.date.toISOString(),
      endDate: keyDate.endDate?.toISOString() ?? null,
      gradeWeight: keyDate.gradeWeight,
      weightDisplay: keyDate.weightDisplay,
      specText: keyDate.specText,
      rubricCriteria: keyDate.rubricCriteria,
      partnerMode: keyDate.partnerMode,
      estimatedHours: keyDate.estimatedHours,
      assessment: keyDate.assessment,
      topics: keyDate.topics,
      concepts: enrichedConcepts,
      syllabus: keyDate.syllabus,
    },
  });
}
