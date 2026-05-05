import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  requireAuth,
  isErrorResponse,
  parseBody,
  apiError,
  notFound,
} from "@/lib/api-utils";
import {
  updateAssignment,
  deleteAssignment,
  AssignmentError,
} from "@/lib/services/assignments";
import {
  AssignmentMode,
  AssignmentStatus,
  GroupCreationMode,
} from "@/generated/prisma/enums";

const UpdateSchema = z
  .object({
    title: z.string().min(1).max(200).optional(),
    instructionsText: z.string().max(20000).optional(),
    dueAt: z.string().datetime().nullable().optional(),
    status: z.nativeEnum(AssignmentStatus).optional(),
    mode: z.nativeEnum(AssignmentMode).optional(),
    groupCreationMode: z
      .nativeEnum(GroupCreationMode)
      .nullable()
      .optional(),
    maxGroupSize: z.number().int().min(2).max(20).nullable().optional(),
    submissionsLocked: z.boolean().optional(),
    chatEnabled: z.boolean().optional(),
    instructionMaterialVisibleToStudents: z.boolean().optional(),
  })
  .strict();

export async function GET(
  _req: Request,
  {
    params,
  }: { params: Promise<{ courseId: string; assignmentId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { courseId, assignmentId } = await params;

  // Owner check via course join.
  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: { select: { id: true, professorId: true } },
      instructionsMaterial: {
        select: {
          id: true,
          title: true,
          originalFileName: true,
          fileSize: true,
          processingStatus: true,
          analysisStatus: true,
          insight: {
            select: {
              shortSummary: true,
              detailedSummary: true,
              keyTakeaways: true,
              learningObjectives: true,
              difficultyLevel: true,
            },
          },
        },
      },
      _count: { select: { submissions: true, groups: true } },
    },
  });
  if (!a || a.courseId !== courseId) return notFound();
  if (a.course.professorId !== auth.userId) return apiError("Forbidden", 403);

  return NextResponse.json({ assignment: a });
}

export async function PATCH(
  req: Request,
  {
    params,
  }: { params: Promise<{ courseId: string; assignmentId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { assignmentId } = await params;
  const body = await parseBody(req, UpdateSchema);
  if (body instanceof NextResponse) return body;
  try {
    const updated = await updateAssignment(assignmentId, auth.userId, {
      ...body,
      dueAt:
        body.dueAt === undefined
          ? undefined
          : body.dueAt === null
            ? null
            : new Date(body.dueAt),
    });
    return NextResponse.json({ assignment: updated });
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
    await deleteAssignment(assignmentId, auth.userId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AssignmentError) return apiError(err.message, err.status);
    throw err;
  }
}
