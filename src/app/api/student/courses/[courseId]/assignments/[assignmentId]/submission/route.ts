import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import {
  getMySubmission,
  submitOrReplaceFile,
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
    const submission = await getMySubmission(assignmentId, auth.userId);
    return NextResponse.json({ submission });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}

export async function POST(
  req: Request,
  {
    params,
  }: { params: Promise<{ courseId: string; assignmentId: string }> }
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { assignmentId } = await params;
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return apiError("file field is required", 400);
    }
    const result = await submitOrReplaceFile(assignmentId, auth.userId, file);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
