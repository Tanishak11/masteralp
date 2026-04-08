import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { getMaterialUsageSummary } from "@/lib/services/material-graph";

/**
 * GET /api/materials/:materialId/usage
 *
 * Returns the knowledge-graph usage summary for a single material:
 *   - how many assessments / study plans / questions trace back to it
 *   - which course topics & concepts the extracted entries link to
 *   - the link provenance breakdown (exact / fuzzy / manual / unlinked)
 *
 * Drives the "Used in" + "Knowledge linkage" panels on the materials
 * detail page.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ materialId: string }> },
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { materialId } = await params;

  try {
    // Authorisation: only the material owner or someone enrolled in the
    // material's course can read its usage.
    const material = await db.material.findUnique({
      where: { id: materialId },
      select: { id: true, userId: true, courseId: true, title: true },
    });
    if (!material) return apiError("Material not found", 404);

    if (material.userId !== userId && material.courseId) {
      const enrolled = await db.enrollment.findFirst({
        where: { studentId: userId, courseId: material.courseId },
        select: { id: true },
      });
      const isProfessor = await db.course.findFirst({
        where: { id: material.courseId, professorId: userId },
        select: { id: true },
      });
      if (!enrolled && !isProfessor) {
        return apiError("Forbidden", 403);
      }
    } else if (material.userId !== userId) {
      return apiError("Forbidden", 403);
    }

    const summary = await getMaterialUsageSummary(materialId);

    return NextResponse.json({
      material: { id: material.id, title: material.title },
      ...summary,
    });
  } catch (err) {
    logger.error("Material usage lookup failed", {
      materialId,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Failed to load material usage", 500);
  }
}
