import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import {
  listSubmissionsForProfessor,
  AssignmentError,
} from "@/lib/services/assignments";

export async function GET(
  _req: Request,
  {
    params,
  }: { params: Promise<{ courseId: string; assignmentId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { assignmentId } = await params;
  try {
    const result = await listSubmissionsForProfessor(
      assignmentId,
      auth.userId
    );
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
