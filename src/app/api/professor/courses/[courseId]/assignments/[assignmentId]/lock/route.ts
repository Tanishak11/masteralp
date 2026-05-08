import { NextResponse } from "next/server";
import { z } from "zod";
import {
  requireAuth,
  isErrorResponse,
  parseBody,
  apiError,
} from "@/lib/api-utils";
import { lockSubmissions, AssignmentError } from "@/lib/services/assignments";

const Schema = z.object({ locked: z.boolean() });

export async function POST(
  req: Request,
  {
    params,
  }: { params: Promise<{ courseId: string; assignmentId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { assignmentId } = await params;
  const body = await parseBody(req, Schema);
  if (body instanceof NextResponse) return body;
  try {
    await lockSubmissions(assignmentId, auth.userId, body.locked);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
