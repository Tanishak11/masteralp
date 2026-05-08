import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import {
  professorDeleteGroup,
  AssignmentError,
} from "@/lib/services/assignments";

export async function DELETE(
  _req: Request,
  {
    params,
  }: {
    params: Promise<{
      courseId: string;
      assignmentId: string;
      groupId: string;
    }>;
  }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { assignmentId, groupId } = await params;
  try {
    await professorDeleteGroup(assignmentId, groupId, auth.userId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
