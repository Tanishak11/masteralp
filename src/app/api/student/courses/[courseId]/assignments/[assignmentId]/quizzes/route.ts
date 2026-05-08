import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import {
  listPublishedQuizzesForAssignment,
  AssignmentError,
} from "@/lib/services/assignments";

export async function GET(
  _req: Request,
  {
    params,
  }: { params: Promise<{ courseId: string; assignmentId: string }> }
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { assignmentId } = await params;
  try {
    const quizzes = await listPublishedQuizzesForAssignment(
      assignmentId,
      auth.userId
    );
    return NextResponse.json({ quizzes });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
