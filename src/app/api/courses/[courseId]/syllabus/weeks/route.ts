import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";

const createSchema = z.object({
  weekNumber: z.number().int().min(1),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  title: z.string().optional(),
  theme: z.string().optional(),
  isBreak: z.boolean().optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const { courseId } = await params;
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;

  const syllabus = await db.syllabus.findFirst({
    where: { courseId, course: { professorId: auth.userId } },
    select: { id: true },
  });
  if (!syllabus) return apiError("Course or syllabus not found", 404);

  let body: z.infer<typeof createSchema>;
  try {
    body = createSchema.parse(await req.json());
  } catch {
    return apiError("Invalid body", 400);
  }

  const start = new Date(body.startDate);
  const end = new Date(body.endDate);
  if (end.getTime() <= start.getTime()) {
    return apiError("endDate must be after startDate", 422);
  }

  try {
    const week = await db.syllabusWeek.create({
      data: {
        syllabusId: syllabus.id,
        weekNumber: body.weekNumber,
        startDate: start,
        endDate: end,
        title: body.title,
        theme: body.theme,
        isBreak: body.isBreak ?? false,
        sortOrder: body.weekNumber,
      },
    });
    return NextResponse.json({ week }, { status: 201 });
  } catch {
    return apiError(`Week ${body.weekNumber} already exists for this syllabus`, 409);
  }
}
