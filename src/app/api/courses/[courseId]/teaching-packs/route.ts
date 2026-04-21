import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import {
  apiError,
  isErrorResponse,
  notFound,
  parseBody,
  requireAuth,
} from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import {
  generateTeachingPack,
  type TeachingPackContent,
} from "@/lib/services/teaching-pack-generator";

const createSchema = z.object({
  syllabusWeekNumber: z.number().int().positive().nullable(),
  customPrompt: z.string().max(2000).nullable().optional(),
  title: z.string().min(1).max(200).optional(),
});

async function ensureCourseOwnership(courseId: string, userId: string) {
  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  return !!course;
}

/// Filter helper — Prisma JSON-path filtering varies by DB; we simply
/// fetch this professor's TEACHING_PACK rows and filter in JS. Volume
/// per professor is tiny (dozens, not millions).
function isPackForCourse(content: unknown, courseId: string): boolean {
  if (!content || typeof content !== "object") return false;
  return (content as { courseId?: string }).courseId === courseId;
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { courseId } = await params;
  if (!(await ensureCourseOwnership(courseId, userId))) {
    return notFound("Course not found");
  }

  const rows = await db.generatedContent.findMany({
    where: { userId, type: "TEACHING_PACK" },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, content: true, createdAt: true },
  });

  const packs = rows
    .filter((r) => isPackForCourse(r.content, courseId))
    .map((r) => {
      const c = r.content as unknown as TeachingPackContent;
      return {
        id: r.id,
        title: r.title,
        weekNumber: c.syllabusWeekNumber ?? null,
        weekLabel: c.weekLabel ?? null,
        customPrompt: c.customPrompt ?? null,
        slideCount: c.slideDeck?.slides?.length ?? 0,
        createdAt: r.createdAt.toISOString(),
      };
    });

  return NextResponse.json({ packs });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { courseId } = await params;
  if (!(await ensureCourseOwnership(courseId, userId))) {
    return notFound("Course not found");
  }

  const parsed = await parseBody(req, createSchema);
  if (parsed instanceof NextResponse) return parsed;
  const body = parsed;

  if (!body.syllabusWeekNumber && !body.customPrompt?.trim()) {
    return apiError("Provide a syllabus week or a custom prompt.", 422);
  }

  try {
    const result = await generateTeachingPack({
      courseId,
      professorId: userId,
      syllabusWeekNumber: body.syllabusWeekNumber,
      customPrompt: body.customPrompt ?? null,
    });

    const created = await db.generatedContent.create({
      data: {
        userId,
        type: "TEACHING_PACK",
        title: body.title ?? result.suggestedTitle,
        content: result.content as unknown as object,
      },
      select: { id: true, title: true, createdAt: true },
    });

    logger.info("Teaching pack generated", {
      packId: created.id,
      courseId,
      weekNumber: body.syllabusWeekNumber,
      hasCustom: !!body.customPrompt?.trim(),
      slideCount: result.content.slideDeck.slides.length,
    });

    return NextResponse.json({
      pack: {
        id: created.id,
        title: created.title,
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (err) {
    logger.error("Teaching pack generation failed", {
      error: err instanceof Error ? err.message : String(err),
      courseId,
    });
    return apiError(
      err instanceof Error ? err.message : "Generation failed",
      500
    );
  }
}
