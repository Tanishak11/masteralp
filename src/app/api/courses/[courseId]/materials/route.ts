import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod/v4";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
const materialTypeEnum = z.enum([
  "TEXTBOOK",
  "SLIDES",
  "VIDEO",
  "ARTICLE",
  "NOTES",
  "PRACTICE_SET",
  "OTHER",
]);

const createMaterialSchema = z.object({
  title: z.string().min(1),
  type: materialTypeEnum,
  description: z.string().optional(),
  source: z.string().optional(),
  tags: z.array(z.string()).optional(),
  approvedForAi: z.boolean().optional(),
});

async function assertProfessorCourse(sessionUserId: string, courseId: string) {
  return db.course.findFirst({
    where: { id: courseId, professorId: sessionUserId },
    select: { id: true },
  });
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;
  const course = await assertProfessorCourse(userId, courseId);
  if (!course) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Serve from the modern `Material` table. The legacy `CourseMaterial`
  // table is being retired — the two views were previously reading from
  // different tables, which caused the "material added to General
  // doesn't appear in the course-specific view" bug. Shape-compat with
  // the old response so nothing downstream breaks.
  const modernMaterials = await db.material.findMany({
    where: { courseId, userId },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      materialType: true,
      description: true,
      storagePath: true,
      tags: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  const materials = modernMaterials.map((m) => ({
    id: m.id,
    title: m.title,
    type: m.materialType,
    description: m.description,
    source: m.storagePath,
    approvedForAi: true,
    tags: m.tags ?? [],
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  }));

  return NextResponse.json({ materials });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;
  const course = await assertProfessorCourse(userId, courseId);
  if (!course) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = createMaterialSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { tags, ...rest } = parsed.data;
  const material = await db.courseMaterial.create({
    data: {
      courseId,
      title: rest.title,
      type: rest.type,
      description: rest.description || null,
      source: rest.source || null,
      approvedForAi: rest.approvedForAi ?? false,
      tags: tags?.length ? tags : undefined,
    },
  });

  return NextResponse.json({ material }, { status: 201 });
}
