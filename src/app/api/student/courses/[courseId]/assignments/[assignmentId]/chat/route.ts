import { NextResponse } from "next/server";
import { z } from "zod";
import {
  requireAuth,
  isErrorResponse,
  parseBody,
  apiError,
} from "@/lib/api-utils";
import {
  askAssignmentTutor,
  listChatHistory,
} from "@/lib/services/assignment-chat";
import { AssignmentError } from "@/lib/services/assignments";

const AskSchema = z.object({ message: z.string().min(1).max(4000) });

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
    const messages = await listChatHistory(assignmentId, auth.userId);
    return NextResponse.json({ messages });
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
  const body = await parseBody(req, AskSchema);
  if (body instanceof NextResponse) return body;
  try {
    const { answer, turnId } = await askAssignmentTutor({
      assignmentId,
      studentId: auth.userId,
      question: body.message,
    });
    return NextResponse.json({ answer, turnId });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
