import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, isErrorResponse, parseBody, apiError } from "@/lib/api-utils";
import {
  createAssignment,
  listAssignmentsForProfessor,
  AssignmentError,
} from "@/lib/services/assignments";
import {
  AssignmentMode,
  GroupCreationMode,
} from "@/generated/prisma/enums";

const CreateSchema = z.object({
  title: z.string().min(1).max(200),
  instructionsText: z.string().max(20000).optional(),
  dueAt: z.string().datetime().optional().nullable(),
  mode: z.nativeEnum(AssignmentMode).optional(),
  groupCreationMode: z.nativeEnum(GroupCreationMode).optional().nullable(),
  maxGroupSize: z.number().int().min(2).max(20).optional().nullable(),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { courseId } = await params;
  try {
    const items = await listAssignmentsForProfessor(courseId, auth.userId);
    return NextResponse.json({ assignments: items });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { courseId } = await params;
  const body = await parseBody(req, CreateSchema);
  if (body instanceof NextResponse) return body;
  try {
    const created = await createAssignment(courseId, auth.userId, {
      title: body.title,
      instructionsText: body.instructionsText,
      dueAt: body.dueAt ? new Date(body.dueAt) : null,
      mode: body.mode,
      groupCreationMode: body.groupCreationMode,
      maxGroupSize: body.maxGroupSize,
    });
    return NextResponse.json({ assignment: created }, { status: 201 });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
