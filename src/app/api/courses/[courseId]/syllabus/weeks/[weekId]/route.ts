import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";

const patchSchema = z.object({
  title: z.string().nullable().optional(),
  theme: z.string().nullable().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  isBreak: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  notesMd: z.string().nullable().optional(),
});

async function requireWeek(courseId: string, weekId: string, userId: string) {
  const week = await db.syllabusWeek.findFirst({
    where: {
      id: weekId,
      syllabus: { courseId, course: { professorId: userId } },
    },
    include: { syllabus: { select: { id: true } } },
  });
  return week ?? null;
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ courseId: string; weekId: string }> }
) {
  const { courseId, weekId } = await params;
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;

  const week = await requireWeek(courseId, weekId, auth.userId);
  if (!week) return apiError("Week not found", 404);

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await req.json());
  } catch {
    return apiError("Invalid body", 400);
  }

  const start = body.startDate ? new Date(body.startDate) : week.startDate;
  const end = body.endDate ? new Date(body.endDate) : week.endDate;
  if (end.getTime() <= start.getTime()) {
    return apiError("endDate must be after startDate", 422);
  }

  // Reject overlaps with adjacent weeks in the same syllabus.
  const siblings = await db.syllabusWeek.findMany({
    where: {
      syllabusId: week.syllabusId,
      NOT: { id: weekId },
    },
    select: { id: true, weekNumber: true, startDate: true, endDate: true },
  });
  for (const s of siblings) {
    const overlap =
      start.getTime() <= s.endDate.getTime() && end.getTime() >= s.startDate.getTime();
    if (overlap) {
      return apiError(
        `Date range overlaps week ${s.weekNumber}. Adjust that week first.`,
        422
      );
    }
  }

  const updated = await db.syllabusWeek.update({
    where: { id: weekId },
    data: {
      title: body.title,
      theme: body.theme,
      startDate: start,
      endDate: end,
      isBreak: body.isBreak,
      sortOrder: body.sortOrder,
      notesMd: body.notesMd,
    },
  });
  return NextResponse.json({ week: updated });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; weekId: string }> }
) {
  const { courseId, weekId } = await params;
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;

  const week = await requireWeek(courseId, weekId, auth.userId);
  if (!week) return apiError("Week not found", 404);

  await db.syllabusWeek.delete({ where: { id: weekId } });
  return NextResponse.json({ ok: true });
}
