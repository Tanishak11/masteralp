import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";

// ───────────────────────────────────────────────────────────────────────────
//  GET /api/courses/[courseId]/deliverables
//
//  Unified upcoming-graded-work timeline for the calling student. Merges
//  published Assessments and graded SyllabusKeyDates on published syllabi,
//  sorted by due date. Enrollment (OR course-ownership for professor
//  preview) is required.
// ───────────────────────────────────────────────────────────────────────────

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const { courseId } = await params;
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  // Enrolled-or-owner check (the student-dashboard pattern).
  const enrollment = await db.enrollment.findFirst({
    where: { courseId, studentId: userId },
    select: { id: true },
  });
  const ownsCourse = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!enrollment && !ownsCourse) return apiError("Course not found", 404);

  const now = new Date();
  const [assessments, keyDates, syllabus] = await Promise.all([
    db.assessment.findMany({
      where: {
        courseId,
        status: "PUBLISHED",
      },
      orderBy: { closesAt: "asc" },
      select: {
        id: true,
        title: true,
        type: true,
        closesAt: true,
        publishedAt: true,
        totalPoints: true,
      },
    }),
    db.syllabusKeyDate.findMany({
      where: {
        syllabus: { courseId, isPublished: true },
        isGraded: true,
      },
      orderBy: { date: "asc" },
      select: {
        id: true,
        type: true,
        title: true,
        date: true,
        endDate: true,
        gradeWeight: true,
        weightDisplay: true,
        partnerMode: true,
        assessmentId: true,
        _count: { select: { topics: true, concepts: true } },
      },
    }),
    db.syllabus.findUnique({
      where: { courseId },
      select: { gradeBreakdown: true, isPublished: true },
    }),
  ]);

  // Dedup: a SyllabusKeyDate linked to an Assessment shows up as the
  // Assessment row only (clicking it routes to /student/assessments/[id]).
  const assessmentIdsLinked = new Set(
    keyDates.map((k) => k.assessmentId).filter((id): id is string => id !== null)
  );

  interface DeliverableRow {
    kind: "assessment" | "keydate";
    id: string;
    title: string;
    type: string;
    dueAt: string | null;
    gradeWeight: number | null;
    weightDisplay: string | null;
    partnerMode: string | null;
    conceptCount: number;
    topicCount: number;
    isPast: boolean;
  }

  const rows: DeliverableRow[] = [];
  for (const a of assessments) {
    if (assessmentIdsLinked.has(a.id)) continue; // rendered via keydate below
    const dueAt = a.closesAt;
    rows.push({
      kind: "assessment",
      id: a.id,
      title: a.title,
      type: a.type,
      dueAt: dueAt ? dueAt.toISOString() : null,
      gradeWeight: null,
      weightDisplay: null,
      partnerMode: null,
      conceptCount: 0,
      topicCount: 0,
      isPast: dueAt ? dueAt.getTime() < now.getTime() : false,
    });
  }
  for (const k of keyDates) {
    rows.push({
      kind: "keydate",
      id: k.id,
      title: k.title,
      type: k.type,
      dueAt: k.date.toISOString(),
      gradeWeight: k.gradeWeight,
      weightDisplay: k.weightDisplay,
      partnerMode: k.partnerMode,
      conceptCount: k._count.concepts,
      topicCount: k._count.topics,
      isPast: k.date.getTime() < now.getTime(),
    });
  }
  rows.sort((a, b) => {
    const aT = a.dueAt ? new Date(a.dueAt).getTime() : Infinity;
    const bT = b.dueAt ? new Date(b.dueAt).getTime() : Infinity;
    return aT - bT;
  });

  return NextResponse.json({
    deliverables: rows,
    gradeBreakdown: syllabus?.isPublished ? syllabus.gradeBreakdown : null,
  });
}
