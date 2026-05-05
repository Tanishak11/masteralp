import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import {
  professorAddGroupMember,
  AssignmentError,
} from "@/lib/services/assignments";

const bodySchema = z.object({
  studentId: z.string().min(1),
});

export async function POST(
  req: Request,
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
  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return apiError("studentId is required", 400);
  }
  try {
    await professorAddGroupMember(
      assignmentId,
      groupId,
      parsed.data.studentId,
      auth.userId
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
