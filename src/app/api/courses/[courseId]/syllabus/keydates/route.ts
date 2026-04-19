import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";

const createSchema = z.object({
  type: z.enum([
    "EXAM",
    "MIDTERM",
    "FINAL",
    "ASSIGNMENT_DUE",
    "PROJECT_DUE",
    "HOLIDAY",
    "BREAK",
    "DROP_DEADLINE",
    "OTHER",
  ]),
  title: z.string().min(1),
  description: z.string().optional(),
  date: z.string().datetime(),
  endDate: z.string().datetime().optional(),
  assessmentId: z.string().nullable().optional(),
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
  if (!syllabus) return apiError("No syllabus for this course", 404);

  let body: z.infer<typeof createSchema>;
  try {
    body = createSchema.parse(await req.json());
  } catch {
    return apiError("Invalid body", 400);
  }

  // Assessment must belong to the same course if provided.
  if (body.assessmentId) {
    const assessment = await db.assessment.findFirst({
      where: { id: body.assessmentId, courseId },
      select: { id: true },
    });
    if (!assessment) return apiError("Assessment not found in this course", 404);
  }

  const keyDate = await db.syllabusKeyDate.create({
    data: {
      syllabusId: syllabus.id,
      type: body.type,
      title: body.title,
      description: body.description,
      date: new Date(body.date),
      endDate: body.endDate ? new Date(body.endDate) : null,
      assessmentId: body.assessmentId ?? null,
    },
  });
  return NextResponse.json({ keyDate }, { status: 201 });
}
