import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { z } from "zod/v4";

const createAssessmentSchema = z.object({
  title: z.string().min(1),
  type: z.enum(["QUIZ", "EXAM", "BENCHMARK"]),
  instructions: z.string().optional(),
  timeLimit: z.number().positive().optional(),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  const isOwner = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!isOwner) {
    const enrollment = await db.enrollment.findFirst({
      where: { courseId, studentId: userId! },
    });
    if (!enrollment) {
      return apiError("Course not found", 404);
    }
  }

  const assessments = await db.assessment.findMany({
    where: { courseId },
    include: {
      _count: { select: { questions: true, attempts: true } },
      policy: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ assessments });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
  });
  if (!course) {
    return apiError("Course not found", 404);
  }

  const body = await req.json();
  const parsed = createAssessmentSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const assessment = await db.assessment.create({
    data: {
      ...parsed.data,
      courseId,
      policy: {
        create: {},
      },
    },
    include: { policy: true },
  });

  return NextResponse.json({ assessment }, { status: 201 });
}
