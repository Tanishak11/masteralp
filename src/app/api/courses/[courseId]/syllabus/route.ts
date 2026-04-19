import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, apiError } from "@/lib/api-utils";
import {
  parseSyllabusFromText,
  buildHints,
  SyllabusParseError,
} from "@/lib/services/syllabus-parser";
import {
  linkSyllabusEntitiesToCourse,
  loadCourseTaxonomy,
} from "@/lib/services/syllabus-linker";
import { materializeSyllabus } from "@/lib/services/syllabus-materializer";

// ───────────────────────────────────────────────────────────────────────────
//  /api/courses/[courseId]/syllabus
//
//  POST   — create + parse (from materialId or rawText); one syllabus per course.
//  GET    — nested read (weeks → lessons → topics/concepts/objectives, keydates).
//  PATCH  — edit term fields + isPublished.
//  DELETE — cascade-delete the syllabus (materials' syllabusLessonId nulls).
// ───────────────────────────────────────────────────────────────────────────

const postBodySchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("material"),
    materialId: z.string().min(1),
    title: z.string().optional(),
  }),
  z.object({
    mode: z.literal("text"),
    rawText: z.string().min(20),
    title: z.string().optional(),
  }),
]);

const patchBodySchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  termStartDate: z.string().datetime().optional(),
  termEndDate: z.string().datetime().optional(),
  weekStartsOn: z.number().int().min(0).max(6).optional(),
  timeZone: z.string().min(1).optional(),
  isPublished: z.boolean().optional(),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const auth = await requireOwner(await params);
  if (auth instanceof NextResponse) return auth;

  const syllabus = await db.syllabus.findUnique({
    where: { courseId: auth.courseId },
    include: {
      weeks: {
        orderBy: { weekNumber: "asc" },
        include: {
          lessons: {
            orderBy: { lessonNumber: "asc" },
            include: {
              topics: { include: { topic: true } },
              concepts: { include: { concept: true } },
              objectives: { include: { objective: true } },
              materials: { select: { id: true, title: true, originalFileName: true } },
            },
          },
        },
      },
      keyDates: {
        orderBy: { date: "asc" },
        include: {
          assessment: { select: { id: true, title: true } },
          topics: { include: { topic: true } },
          concepts: { include: { concept: true } },
        },
      },
      sourceMaterial: { select: { id: true, title: true } },
    },
  });

  if (!syllabus) return apiError("No syllabus uploaded for this course yet.", 404);
  return NextResponse.json({ syllabus });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const auth = await requireOwner(await params, "PROFESSOR");
  if (auth instanceof NextResponse) return auth;

  const existing = await db.syllabus.findUnique({
    where: { courseId: auth.courseId },
    select: { id: true },
  });
  if (existing) {
    return apiError("A syllabus already exists for this course. Delete or reparse instead.", 409);
  }

  let body: z.infer<typeof postBodySchema>;
  try {
    body = postBodySchema.parse(await req.json());
  } catch {
    return apiError("Expected body with mode=material+materialId or mode=text+rawText.", 400);
  }

  const course = await db.course.findUnique({
    where: { id: auth.courseId },
    select: { id: true, title: true, code: true, term: true },
  });
  if (!course) return apiError("Course not found", 404);

  let rawText: string;
  let materialId: string | null = null;
  let title: string;

  if (body.mode === "material") {
    const material = await db.material.findFirst({
      where: { id: body.materialId, userId: auth.userId },
      select: { id: true, extractedText: true, title: true },
    });
    if (!material) return apiError("Material not found or not accessible.", 404);
    if (!material.extractedText || material.extractedText.trim().length < 20) {
      return apiError(
        "Material text hasn't been extracted yet. Wait for processing to complete.",
        409
      );
    }
    rawText = material.extractedText;
    materialId = material.id;
    title = body.title?.trim() || `${course.code} Syllabus — ${material.title}`;
  } else {
    rawText = body.rawText;
    title = body.title?.trim() || `${course.code} Syllabus`;
  }

  // Create a placeholder row so GET returns parseStatus=PARSING immediately.
  const placeholder = await db.syllabus.create({
    data: {
      courseId: auth.courseId,
      title,
      termStartDate: new Date(), // overwritten by materializer
      termEndDate: new Date(Date.now() + 16 * 7 * 86400_000),
      sourceType: body.mode === "material" ? "UPLOADED_FILE" : "PASTED_TEXT",
      sourceMaterialId: materialId,
      sourceRawText: rawText.slice(0, 60_000),
      parseStatus: "PARSING",
    },
    select: { id: true },
  });

  try {
    const taxonomy = await loadCourseTaxonomy(auth.courseId);
    const hints = buildHints({
      courseTitle: course.title,
      courseCode: course.code,
      term: course.term,
      existingTopics: taxonomy.topics.map((t) => t.name),
      existingConcepts: taxonomy.concepts.map((c) => c.name),
      existingObjectives: taxonomy.objectives.map((o) => o.description),
    });

    const parseResult = await parseSyllabusFromText({ rawText, hints });
    const linked = linkSyllabusEntitiesToCourse({
      parsed: parseResult.parsed,
      taxonomy,
    });

    // Phase A: NEEDS_REVIEW now fires not just on normalization warnings and
    // low confidence, but also when post-enrichment coverage is still below
    // the ready threshold (0.75). This pushes professors into the review UI
    // whenever extraction was sparse — the CS 47 Week 1 clone bug would have
    // been caught here had the quality report existed.
    const needsReview =
      parseResult.normalizationWarnings.length > 0 ||
      parseResult.parsed.confidence < 0.5 ||
      parseResult.parsed.weeks.length === 0 ||
      parseResult.quality.coverageRatio < 0.75 ||
      parseResult.enrichmentUsed;

    // Delete the placeholder immediately before materialize so the unique
    // constraint on courseId lets materialize create the real row. If
    // materialize throws we recreate a FAILED row in the catch block so
    // the UI can show the error state.
    await db.syllabus.delete({ where: { id: placeholder.id } });

    const syllabusId = await materializeSyllabus({
      courseId: auth.courseId,
      linked,
      source: {
        type: body.mode === "material" ? "UPLOADED_FILE" : "PASTED_TEXT",
        materialId,
        rawText,
      },
      title,
      modelUsed: parseResult.modelUsed,
      needsReview,
      parseQuality: parseResult.quality,
      enrichmentUsed: parseResult.enrichmentUsed,
    });

    return NextResponse.json(
      {
        syllabusId,
        parseStatus: needsReview ? "NEEDS_REVIEW" : "READY",
        warnings: parseResult.normalizationWarnings,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown parse error";
    const code = err instanceof SyllabusParseError ? err.code : "unknown";
    logger.warn("syllabus POST: parse failed", {
      courseId: auth.courseId,
      code,
      message,
    });
    // The placeholder may have been deleted before materialize ran and
    // never re-created if materialize threw. Use an upsert-ish flow: try
    // update, then create a FAILED row if the placeholder is gone. Also
    // sweep any partial row left by a failed materialize.
    const existing = await db.syllabus
      .findUnique({ where: { courseId: auth.courseId }, select: { id: true } })
      .catch(() => null);
    if (existing) {
      await db.syllabus
        .update({
          where: { id: existing.id },
          data: { parseStatus: "FAILED", parseError: message },
        })
        .catch(() => {});
    } else {
      await db.syllabus
        .create({
          data: {
            courseId: auth.courseId,
            title,
            termStartDate: new Date(),
            termEndDate: new Date(Date.now() + 16 * 7 * 86400_000),
            sourceType: body.mode === "material" ? "UPLOADED_FILE" : "PASTED_TEXT",
            sourceMaterialId: materialId,
            sourceRawText: rawText.slice(0, 60_000),
            parseStatus: "FAILED",
            parseError: message,
          },
        })
        .catch(() => {});
    }
    return apiError(`Could not parse syllabus: ${message}`, 422);
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const auth = await requireOwner(await params, "PROFESSOR");
  if (auth instanceof NextResponse) return auth;

  let body: z.infer<typeof patchBodySchema>;
  try {
    body = patchBodySchema.parse(await req.json());
  } catch {
    return apiError("Invalid body", 400);
  }

  const syllabus = await db.syllabus.findUnique({
    where: { courseId: auth.courseId },
    select: { id: true, termStartDate: true, termEndDate: true },
  });
  if (!syllabus) return apiError("No syllabus for this course", 404);

  const nextStart = body.termStartDate ? new Date(body.termStartDate) : syllabus.termStartDate;
  const nextEnd = body.termEndDate ? new Date(body.termEndDate) : syllabus.termEndDate;
  if (nextEnd.getTime() <= nextStart.getTime()) {
    return apiError("termEndDate must be after termStartDate", 422);
  }

  const updated = await db.syllabus.update({
    where: { id: syllabus.id },
    data: {
      title: body.title,
      description: body.description,
      termStartDate: nextStart,
      termEndDate: nextEnd,
      weekStartsOn: body.weekStartsOn,
      timeZone: body.timeZone,
      isPublished: body.isPublished,
    },
  });

  return NextResponse.json({ syllabus: updated });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const auth = await requireOwner(await params, "PROFESSOR");
  if (auth instanceof NextResponse) return auth;

  const syllabus = await db.syllabus.findUnique({
    where: { courseId: auth.courseId },
    select: { id: true },
  });
  if (!syllabus) return apiError("No syllabus for this course", 404);

  await db.syllabus.delete({ where: { id: syllabus.id } });
  return NextResponse.json({ ok: true });
}

// ── Helpers ────────────────────────────────────────────────────────────────

async function requireOwner(
  params: { courseId: string },
  ...roles: Array<"PROFESSOR" | "TEACHING_ASSISTANT" | "UNIVERSITY_ADMIN">
): Promise<NextResponse | { courseId: string; userId: string }> {
  const authResult = await requireAuth(...roles);
  if (authResult instanceof NextResponse) return authResult;
  const { userId } = authResult;
  const course = await db.course.findFirst({
    where: { id: params.courseId, professorId: userId },
    select: { id: true },
  });
  if (!course) return apiError("Course not found", 404);
  return { courseId: params.courseId, userId };
}
