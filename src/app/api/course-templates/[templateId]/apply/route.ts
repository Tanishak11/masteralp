import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, notFound, apiError } from "@/lib/api-utils";
import { COURSE_TEMPLATES } from "@/lib/course-templates";
import { logger } from "@/lib/logger";
import { linkConceptsToUniversal } from "@/lib/services/universal-skill-linker";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ templateId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { templateId } = await params;
  const template = COURSE_TEMPLATES.find((t) => t.id === templateId);
  if (!template) return notFound("Template not found");

  let body: { courseId?: string; title?: string; code?: string; term?: string };
  try {
    body = await req.json();
  } catch {
    return apiError("Invalid JSON", 400);
  }

  if (body.courseId) {
    const course = await db.course.findFirst({
      where: { id: body.courseId, professorId: userId },
    });
    if (!course) return notFound("Course not found");

    const [topics, concepts, chapters] = await Promise.all([
      db.topic.createMany({
        data: template.topics.map((t) => ({
          courseId: course.id,
          ...t,
        })),
        skipDuplicates: true,
      }),
      db.concept.createMany({
        data: template.concepts.map((c) => ({
          courseId: course.id,
          ...c,
        })),
        skipDuplicates: true,
      }),
      db.chapter.createMany({
        data: template.chapters.map((ch) => ({
          courseId: course.id,
          ...ch,
        })),
        skipDuplicates: true,
      }),
    ]);

    logger.info("Template applied to existing course", {
      templateId,
      courseId: course.id,
      topics: topics.count,
      concepts: concepts.count,
      chapters: chapters.count,
    });

    // Phase 15 — fire universal-skill-graph auto-linker on every Concept
    // that's still unlinked in this course. Async/best-effort — the
    // template-apply response returns immediately; the nightly backfill
    // catches anything that misses.
    void (async () => {
      const unlinked = await db.concept.findMany({
        where: { courseId: course.id, universalLink: null },
        select: { id: true },
      });
      await linkConceptsToUniversal(unlinked.map((c) => c.id));
    })().catch(() => undefined);

    return NextResponse.json({
      courseId: course.id,
      applied: {
        topics: topics.count,
        concepts: concepts.count,
        chapters: chapters.count,
      },
    });
  }

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { universityId: true },
  });

  if (!user?.universityId) {
    return apiError("User must belong to a university to create courses", 400);
  }

  const title = body.title || template.name;
  const code = body.code || template.id.toUpperCase().replace(/-/g, "");
  const term = body.term || "Fall 2026";

  const course = await db.course.create({
    data: {
      title,
      code,
      term,
      professorId: userId,
      universityId: user.universityId,
      topics: { create: template.topics },
      concepts: { create: template.concepts },
      chapters: { create: template.chapters },
    },
  });

  logger.info("Course created from template", {
    templateId,
    courseId: course.id,
    professorId: userId,
  });

  // Phase 15 — same auto-linker fire as the apply-to-existing branch.
  void (async () => {
    const created = await db.concept.findMany({
      where: { courseId: course.id },
      select: { id: true },
    });
    await linkConceptsToUniversal(created.map((c) => c.id));
  })().catch(() => undefined);

  return NextResponse.json({ courseId: course.id }, { status: 201 });
}
