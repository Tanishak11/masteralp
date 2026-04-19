import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";

const bodySchema = z.object({
  materialId: z.string().min(1),
  lessonId: z.string().nullable(),
});

// POST body { materialId, lessonId } — sets or clears Material.syllabusLessonId.
// The materialId must be visible to the authed professor; the lessonId, if
// set, must belong to a syllabus in the same course.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const { courseId } = await params;
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return apiError("Invalid body", 400);
  }

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: auth.userId },
    select: { id: true },
  });
  if (!course) return apiError("Course not found", 404);

  const material = await db.material.findFirst({
    where: { id: body.materialId, userId: auth.userId },
    select: { id: true },
  });
  if (!material) return apiError("Material not found", 404);

  if (body.lessonId) {
    const lesson = await db.syllabusLesson.findFirst({
      where: { id: body.lessonId, syllabus: { courseId } },
      select: { id: true },
    });
    if (!lesson) return apiError("Lesson not in this course's syllabus", 404);
  }

  const updated = await db.material.update({
    where: { id: material.id },
    data: { syllabusLessonId: body.lessonId },
    select: { id: true, syllabusLessonId: true },
  });
  return NextResponse.json({ material: updated });
}
