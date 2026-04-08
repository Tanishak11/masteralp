import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse, apiError, parseBody } from "@/lib/api-utils";
import {
  manuallyLinkTopicEntry,
  manuallyLinkConceptEntry,
} from "@/lib/services/material-graph";

const bodySchema = z.object({
  kind: z.enum(["topic", "concept"]),
  /** id of the MaterialTopicEntry or MaterialConceptEntry row */
  entryId: z.string().min(1),
  /** id of the course Topic or Concept to link to */
  targetId: z.string().min(1),
});

/**
 * POST /api/materials/:materialId/link
 *
 * Lets a professor manually link an extracted topic/concept entry to a
 * course Topic or Concept. Marked as MANUAL so future re-analysis runs
 * don't overwrite the human decision.
 *
 * Body: { kind: "topic" | "concept", entryId: string, targetId: string }
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ materialId: string }> },
) {
  const authResult = await requireAuth("PROFESSOR", "TEACHING_ASSISTANT", "UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { materialId } = await params;

  const parsed = await parseBody(req, bodySchema);
  if (parsed instanceof NextResponse) return parsed;

  try {
    const material = await db.material.findUnique({
      where: { id: materialId },
      select: { id: true, userId: true, courseId: true },
    });
    if (!material) return apiError("Material not found", 404);

    // Only the uploader OR the course professor can manually link
    let allowed = material.userId === userId;
    if (!allowed && material.courseId) {
      const isProfessor = await db.course.findFirst({
        where: { id: material.courseId, professorId: userId },
        select: { id: true },
      });
      allowed = !!isProfessor;
    }
    if (!allowed) return apiError("Forbidden", 403);

    if (parsed.kind === "topic") {
      const entry = await db.materialTopicEntry.findUnique({
        where: { id: parsed.entryId },
        select: { id: true, materialId: true },
      });
      if (!entry || entry.materialId !== materialId) {
        return apiError("Topic entry not found on this material", 404);
      }
      const target = await db.topic.findUnique({
        where: { id: parsed.targetId },
        select: { id: true, courseId: true },
      });
      if (!target || target.courseId !== material.courseId) {
        return apiError("Target topic must belong to the same course", 400);
      }
      await manuallyLinkTopicEntry(parsed.entryId, parsed.targetId);
    } else {
      const entry = await db.materialConceptEntry.findUnique({
        where: { id: parsed.entryId },
        select: { id: true, materialId: true },
      });
      if (!entry || entry.materialId !== materialId) {
        return apiError("Concept entry not found on this material", 404);
      }
      const target = await db.concept.findUnique({
        where: { id: parsed.targetId },
        select: { id: true, courseId: true },
      });
      if (!target || target.courseId !== material.courseId) {
        return apiError("Target concept must belong to the same course", 400);
      }
      await manuallyLinkConceptEntry(parsed.entryId, parsed.targetId);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    logger.error("Manual material link failed", {
      materialId,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Failed to update link", 500);
  }
}
