import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import {
  listAssignmentsForStudent,
  AssignmentError,
} from "@/lib/services/assignments";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { courseId } = await params;
  try {
    const items = await listAssignmentsForStudent(courseId, auth.userId);
    return NextResponse.json({ assignments: items });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
