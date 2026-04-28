import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { apiError, isErrorResponse, requireAuth } from "@/lib/api-utils";
import {
  generateNudgesForEnrollment,
  readInbox,
} from "@/lib/services/nudges";

const querySchema = z.object({
  courseId: z.string().min(1).optional(),
  generate: z.enum(["true", "false"]).optional(),
});

/**
 * GET /api/mastery-path/nudges?courseId=...&generate=true
 *
 * Returns the student's open inbox. Pass `courseId` to scope to one
 * course (used by the Today banner); omit for the account-wide inbox
 * page.
 *
 * Pass `generate=true` for development / on-demand testing — runs the
 * generator for the specified course before reading. Production uses
 * /api/cron/nightly-nudges instead.
 */
export async function GET(req: Request) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;

  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    courseId: url.searchParams.get("courseId") ?? undefined,
    generate: url.searchParams.get("generate") ?? undefined,
  });
  if (!parsed.success) return apiError("invalid query");

  if (parsed.data.courseId) {
    const enrolled = await db.enrollment.findUnique({
      where: {
        courseId_studentId: {
          courseId: parsed.data.courseId,
          studentId: auth.userId,
        },
      },
      select: { courseId: true },
    });
    if (!enrolled) return apiError("Not enrolled in this course", 404);

    if (parsed.data.generate === "true") {
      await generateNudgesForEnrollment({
        studentId: auth.userId,
        courseId: enrolled.courseId,
      });
    }
  }

  const inbox = await readInbox({
    studentId: auth.userId,
    courseId: parsed.data.courseId ?? undefined,
  });
  return NextResponse.json({ inbox, count: inbox.length });
}
