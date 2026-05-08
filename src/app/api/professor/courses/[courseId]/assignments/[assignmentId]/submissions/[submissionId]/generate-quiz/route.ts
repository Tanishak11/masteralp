import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { generateQuizFromSubmission } from "@/lib/services/assignment-quiz";
import { AssignmentError } from "@/lib/services/assignments";

export async function POST(
  _req: Request,
  {
    params,
  }: {
    params: Promise<{
      courseId: string;
      assignmentId: string;
      submissionId: string;
    }>;
  }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { submissionId } = await params;
  try {
    const result = await generateQuizFromSubmission(submissionId, auth.userId);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
