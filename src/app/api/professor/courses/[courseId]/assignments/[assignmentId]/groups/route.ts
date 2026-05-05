import { NextResponse } from "next/server";
import { z } from "zod";
import {
  requireAuth,
  isErrorResponse,
  parseBody,
  apiError,
} from "@/lib/api-utils";
import {
  listGroupsForProfessor,
  professorCreateGroup,
  autoGenerateGroups,
  AssignmentError,
} from "@/lib/services/assignments";

const CreateSchema = z.object({
  name: z.string().min(1).max(80),
  studentIds: z.array(z.string().min(1)).min(1).max(20),
});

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
    const groups = await listGroupsForProfessor(assignmentId, auth.userId);
    return NextResponse.json({ groups });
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
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { assignmentId } = await params;
  const url = new URL(req.url);
  const action = url.searchParams.get("action");

  try {
    if (action === "auto-generate") {
      const created = await autoGenerateGroups(assignmentId, auth.userId);
      return NextResponse.json({ created }, { status: 201 });
    }
    const body = await parseBody(req, CreateSchema);
    if (body instanceof NextResponse) return body;
    const group = await professorCreateGroup(
      assignmentId,
      auth.userId,
      body.name,
      body.studentIds
    );
    return NextResponse.json({ group }, { status: 201 });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
