import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { requireAuth, isErrorResponse, parseBody } from "@/lib/api-utils";
import { db } from "@/lib/db";

/**
 * POST /api/student/notebook-entry — Phase 18 P18/2 + Phase 19 P19/4.
 *
 * Used by the lecture consolidation flow ("save this lecture's
 * takeaway") and by the /notebook manual composer. Source kinds:
 *   - lecture: refId = SyllabusLesson.id; weekIndex resolved server-side
 *   - manual:  refId = client-supplied id; weekIndex resolved server-side
 *              from the syllabus's latest week (matches lecture pattern)
 *   - session, chat: refId is opaque; weekIndex is required from client
 *
 * Returns:
 *   { ok: false, reason }
 *   { ok: true, entryId }
 */

const inputSchema = z.object({
  courseId: z.string().min(1),
  source: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("lecture"), refId: z.string().min(1) }),
    z.object({
      kind: z.literal("session"),
      refId: z.string().min(1),
      weekIndex: z.number().int().nonnegative(),
    }),
    z.object({
      kind: z.literal("chat"),
      refId: z.string().min(1),
      weekIndex: z.number().int().nonnegative(),
    }),
    z.object({
      kind: z.literal("manual"),
      refId: z.string().min(1),
      weekIndex: z.number().int().nonnegative().optional(),
    }),
  ]),
  lineMarkdown: z.string().min(2).max(800),
  authoredBy: z.enum(["ATLAS", "STUDENT"]).default("ATLAS"),
});

export async function POST(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const parsed = await parseBody(req, inputSchema);
  if (parsed instanceof NextResponse) return parsed;

  const enrollment = await db.enrollment
    .findUnique({
      where: {
        courseId_studentId: {
          courseId: parsed.courseId,
          studentId: userId,
        },
      },
      select: { courseId: true },
    })
    .catch(() => null);
  if (!enrollment) {
    return NextResponse.json(
      { ok: false, reason: "not-enrolled" },
      { status: 403 },
    );
  }

  let weekIndex: number;
  if (parsed.source.kind === "lecture") {
    const lesson = await db.syllabusLesson
      .findUnique({
        where: { id: parsed.source.refId },
        select: {
          syllabus: { select: { courseId: true } },
          week: { select: { weekNumber: true } },
        },
      })
      .catch(() => null);
    if (!lesson || lesson.syllabus.courseId !== parsed.courseId) {
      return NextResponse.json(
        { ok: false, reason: "lecture-not-found" },
        { status: 404 },
      );
    }
    weekIndex = lesson.week.weekNumber;
  } else if (parsed.source.kind === "manual") {
    // Manual lines default to the syllabus's latest week — the same
    // resolution lecture entries get. The client may still pass an
    // explicit weekIndex if it knows better.
    if (typeof parsed.source.weekIndex === "number") {
      weekIndex = parsed.source.weekIndex;
    } else {
      const syllabus = await db.syllabus
        .findUnique({
          where: { courseId: parsed.courseId },
          select: {
            weeks: {
              orderBy: { weekNumber: "desc" },
              take: 1,
              select: { weekNumber: true },
            },
          },
        })
        .catch(() => null);
      weekIndex = syllabus?.weeks[0]?.weekNumber ?? 0;
    }
  } else {
    weekIndex = parsed.source.weekIndex;
  }

  const entry = await db.notebookEntry.create({
    data: {
      studentId: userId,
      courseId: parsed.courseId,
      weekIndex,
      lineMarkdown: parsed.lineMarkdown,
      source: { kind: parsed.source.kind, refId: parsed.source.refId },
      authoredBy: parsed.authoredBy,
    },
    select: { id: true },
  });

  return NextResponse.json({ ok: true, entryId: entry.id });
}
