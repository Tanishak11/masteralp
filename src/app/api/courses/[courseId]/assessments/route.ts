import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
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
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { courseId } = await params;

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
  const session = await auth();
  if (!session?.user || session.user.role !== "PROFESSOR") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { courseId } = await params;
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
