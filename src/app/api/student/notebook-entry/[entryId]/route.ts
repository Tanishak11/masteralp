import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { requireAuth, isErrorResponse, parseBody } from "@/lib/api-utils";
import { db } from "@/lib/db";

/**
 * PATCH | DELETE /api/student/notebook-entry/[entryId] — Phase 19 P19/3.
 *
 * Edits and soft-deletes for the student's own NotebookEntry rows.
 * The list endpoint (`/api/student/notebook`) already filters out
 * `deletedAt is not null`, so a soft-deleted row disappears from the
 * UI immediately.
 *
 * PATCH body: { lineMarkdown }
 * DELETE: no body
 *
 * Returns: { ok: true } on success, 404 / 403 otherwise.
 */

const patchSchema = z.object({
  lineMarkdown: z.string().min(2).max(800),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ entryId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { entryId } = await params;

  const parsed = await parseBody(req, patchSchema);
  if (parsed instanceof NextResponse) return parsed;

  const ownership = await db.notebookEntry
    .findUnique({
      where: { id: entryId },
      select: { studentId: true, deletedAt: true },
    })
    .catch(() => null);
  if (!ownership || ownership.deletedAt) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }
  if (ownership.studentId !== userId) {
    return NextResponse.json({ ok: false }, { status: 403 });
  }

  await db.notebookEntry.update({
    where: { id: entryId },
    data: {
      lineMarkdown: parsed.lineMarkdown.trim(),
      studentEdited: true,
    },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ entryId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { entryId } = await params;

  const ownership = await db.notebookEntry
    .findUnique({
      where: { id: entryId },
      select: { studentId: true, deletedAt: true },
    })
    .catch(() => null);
  if (!ownership || ownership.deletedAt) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }
  if (ownership.studentId !== userId) {
    return NextResponse.json({ ok: false }, { status: 403 });
  }

  await db.notebookEntry.update({
    where: { id: entryId },
    data: { deletedAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
