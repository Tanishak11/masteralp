import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import {
  syncRoster,
  pushGrades,
  fetchCanvasCourses,
  ensureValidToken,
  type LMSConfig,
} from "@/lib/services/lms";
import { z } from "zod/v4";
import { logger } from "@/lib/logger";

const syncSchema = z.object({
  action: z.enum(["roster", "grades", "courses", "map_course"]),
  courseId: z.string().optional(),
  assessmentId: z.string().optional(),
  canvasCourseId: z.string().optional(),
});

export async function POST(req: Request) {
  const authResult = await requireAuth("PROFESSOR", "UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();
  const parsed = syncSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues.map((i) => i.message).join(", "), 422);
  }

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { universityId: true },
  });

  if (!user?.universityId) {
    return apiError("No university associated", 400);
  }

  const integration = await db.integration.findFirst({
    where: { orgId: user.universityId, type: "LMS_CANVAS", status: "CONNECTED" },
  });

  if (!integration) {
    return apiError("No active Canvas LMS connection", 404);
  }

  try {
    await ensureValidToken(integration.id);
  } catch {
    return apiError("Canvas connection expired. Please reconnect.", 401);
  }

  const { action, courseId, assessmentId, canvasCourseId } = parsed.data;

  try {
    switch (action) {
      case "courses": {
        const config = integration.config as unknown as LMSConfig;
        const courses = await fetchCanvasCourses(config);
        return NextResponse.json({
          courses: courses.map((c) => ({
            id: String(c.id),
            name: c.name,
            code: c.course_code,
            students: c.total_students,
          })),
        });
      }

      case "map_course": {
        if (!canvasCourseId) return apiError("canvasCourseId is required", 422);
        const config = integration.config as unknown as LMSConfig;
        const updatedConfig: LMSConfig = { ...config, canvasCourseId };

        await db.integration.update({
          where: { id: integration.id },
          data: { config: JSON.parse(JSON.stringify(updatedConfig)) },
        });

        return NextResponse.json({ mapped: true, canvasCourseId });
      }

      case "roster": {
        if (!courseId) return apiError("courseId is required for roster sync", 422);

        const course = await db.course.findFirst({
          where: { id: courseId, professorId: userId },
        });
        if (!course) return apiError("Course not found", 404);

        const result = await syncRoster(integration.id, courseId);
        return NextResponse.json(result);
      }

      case "grades": {
        if (!assessmentId) return apiError("assessmentId is required for grade sync", 422);

        const assessment = await db.assessment.findUnique({
          where: { id: assessmentId },
          include: { course: { select: { professorId: true } } },
        });
        if (!assessment || assessment.course.professorId !== userId) {
          return apiError("Assessment not found", 404);
        }

        const result = await pushGrades(integration.id, assessmentId);
        return NextResponse.json(result);
      }

      default:
        return apiError("Unknown action", 400);
    }
  } catch (err) {
    logger.error("LMS sync failed", {
      action,
      integrationId: integration.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError(
      `Sync failed: ${err instanceof Error ? err.message : "Unknown error"}`,
      500
    );
  }
}
