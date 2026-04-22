import { db } from "@/lib/db";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  // Defense-in-depth: explicit PROFESSOR role check. The existing
  // `professorId: userId` filter below already prevents non-owners from
  // duplicating a course, but gating on role means a STUDENT probe returns
  // a consistent 403 (matching /api/courses and /api/course-templates/apply)
  // instead of a 404 that hints "course doesn't exist".
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  const source = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    include: {
      topics: { select: { name: true } },
      concepts: { select: { name: true } },
      chapters: { select: { name: true, number: true } },
      learningObjectives: { select: { code: true, description: true } },
    },
  });

  if (!source) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const newTerm = body.term || `${source.term} (Copy)`;
  const newTitle = body.title || source.title;

  const duplicate = await db.course.create({
    data: {
      title: newTitle,
      code: source.code,
      term: newTerm,
      description: source.description,
      professorId: userId,
      universityId: source.universityId,
      topics: {
        create: source.topics.map((t) => ({ name: t.name })),
      },
      concepts: {
        create: source.concepts.map((c) => ({ name: c.name })),
      },
      chapters: {
        create: source.chapters.map((ch) => ({
          name: ch.name,
          number: ch.number,
        })),
      },
      learningObjectives: {
        create: source.learningObjectives.map((lo) => ({
          code: lo.code,
          description: lo.description,
        })),
      },
    },
  });

  return NextResponse.json({ course: duplicate });
}
