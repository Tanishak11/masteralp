import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import {
  approveMaterialCandidate,
  approveQuestionCandidate,
} from "@/lib/services/materials-growth";

export const dynamic = "force-dynamic";

/**
 * POST /api/professor/courses/[courseId]/review/[candidateId]/approve
 *   ?type=material  — promotes a MaterialCandidate to a CourseMaterial
 *   ?type=question  — promotes a QuestionCandidate to a Question
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string; candidateId: string }> },
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId, session } = authResult;
  const role = session.user.role;

  const { courseId, candidateId } = await params;
  const url = new URL(req.url);
  const type = url.searchParams.get("type");
  if (type !== "material" && type !== "question") {
    return NextResponse.json(
      { error: "type query param must be 'material' or 'question'" },
      { status: 400 },
    );
  }

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true },
  });
  if (!course) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }
  if (course.professorId !== userId && role !== "MASTERALP_STAFF") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    if (type === "material") {
      const result = await approveMaterialCandidate({
        candidateId,
        approverUserId: userId,
      });
      return NextResponse.json({ ok: true, materialId: result.materialId });
    }
    const result = await approveQuestionCandidate({
      candidateId,
      approverUserId: userId,
    });
    return NextResponse.json({ ok: true, questionId: result.questionId });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
