import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import {
  uploadInstructionsFile,
  deleteInstructionsFile,
  AssignmentError,
} from "@/lib/services/assignments";

export async function POST(
  req: Request,
  {
    params,
  }: { params: Promise<{ courseId: string; assignmentId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { assignmentId } = await params;
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return apiError("file field is required", 400);
    }
    const result = await uploadInstructionsFile(
      assignmentId,
      auth.userId,
      file
    );
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}

export async function DELETE(
  _req: Request,
  {
    params,
  }: { params: Promise<{ courseId: string; assignmentId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { assignmentId } = await params;
  try {
    await deleteInstructionsFile(assignmentId, auth.userId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
