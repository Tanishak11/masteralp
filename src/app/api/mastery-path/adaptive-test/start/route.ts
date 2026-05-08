import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { startAdaptiveTest } from "@/lib/services/adaptive-test";

export const dynamic = "force-dynamic";

const startBodySchema = z.object({
  courseId: z.string().min(1),
  conceptId: z.string().min(1),
  sessionId: z.string().nullable().optional(),
});

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = startBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Bad request", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const enrolled = await db.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId: parsed.data.courseId, studentId: userId },
    },
    select: { courseId: true },
  });
  if (!enrolled) {
    return NextResponse.json(
      { error: "Not enrolled in this course" },
      { status: 404 },
    );
  }

  const concept = await db.concept.findFirst({
    where: { id: parsed.data.conceptId, courseId: parsed.data.courseId },
    select: { id: true },
  });
  if (!concept) {
    return NextResponse.json(
      { error: "Concept not found in this course" },
      { status: 404 },
    );
  }

  const result = await startAdaptiveTest({
    studentId: userId,
    courseId: parsed.data.courseId,
    conceptId: parsed.data.conceptId,
    sessionId: parsed.data.sessionId ?? null,
  });
  return NextResponse.json(result);
}
