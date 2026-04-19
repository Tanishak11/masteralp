import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";

const createSchema = z.object({
  weekId: z.string().min(1),
  lessonNumber: z.number().int().min(1),
  title: z.string().min(1),
  kind: z
    .enum(["LECTURE", "DISCUSSION", "LAB", "RECITATION", "EXAM", "HOLIDAY", "REVIEW", "OTHER"])
    .optional(),
  summary: z.string().optional(),
  scheduledAt: z.string().datetime().optional(),
  durationMinutes: z.number().int().optional(),
  globalLessonNumber: z.number().int().optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const { courseId } = await params;
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;

  let body: z.infer<typeof createSchema>;
  try {
    body = createSchema.parse(await req.json());
  } catch {
    return apiError("Invalid body", 400);
  }

  const week = await db.syllabusWeek.findFirst({
    where: {
      id: body.weekId,
      syllabus: { courseId, course: { professorId: auth.userId } },
    },
    select: { id: true, syllabusId: true },
  });
  if (!week) return apiError("Week not found for this course", 404);

  try {
    const lesson = await db.syllabusLesson.create({
      data: {
        syllabusId: week.syllabusId,
        weekId: week.id,
        lessonNumber: body.lessonNumber,
        title: body.title,
        kind: body.kind ?? "LECTURE",
        summary: body.summary,
        scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null,
        durationMinutes: body.durationMinutes,
        globalLessonNumber: body.globalLessonNumber,
        sortOrder: body.lessonNumber,
      },
    });
    return NextResponse.json({ lesson }, { status: 201 });
  } catch {
    return apiError(`Lesson ${body.lessonNumber} already exists in this week`, 409);
  }
}
