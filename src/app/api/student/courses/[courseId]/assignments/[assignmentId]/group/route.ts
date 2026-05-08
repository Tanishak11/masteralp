import { NextResponse } from "next/server";
import { z } from "zod";
import {
  requireAuth,
  isErrorResponse,
  parseBody,
  apiError,
} from "@/lib/api-utils";
import {
  getMyGroup,
  studentJoinGroupByCode,
  studentCreateSelfAssignGroup,
  AssignmentError,
} from "@/lib/services/assignments";

const JoinSchema = z.object({ code: z.string().min(1).max(20) });
const CreateSchema = z.object({ name: z.string().min(1).max(80) });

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
    const group = await getMyGroup(assignmentId, auth.userId);
    return NextResponse.json({ group });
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
  const url = new URL(req.url);
  const action = url.searchParams.get("action");
  try {
    if (action === "create") {
      const body = await parseBody(req, CreateSchema);
      if (body instanceof NextResponse) return body;
      const created = await studentCreateSelfAssignGroup(
        assignmentId,
        auth.userId,
        body.name
      );
      return NextResponse.json(
        { group: { id: created.id, name: created.name, joinCode: created.joinCode } },
        { status: 201 }
      );
    }
    const body = await parseBody(req, JoinSchema);
    if (body instanceof NextResponse) return body;
    const result = await studentJoinGroupByCode(
      assignmentId,
      auth.userId,
      body.code
    );
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
