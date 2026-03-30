import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod/v4";

const addItemSchema = z.object({
  type: z.enum(["topic", "concept", "chapter", "objective"]),
  name: z.string().min(1),
  code: z.string().optional(),
  description: z.string().optional(),
  number: z.number().optional(),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { courseId } = await params;

  const [topics, concepts, chapters, objectives] = await Promise.all([
    db.topic.findMany({ where: { courseId }, orderBy: { sortOrder: "asc" } }),
    db.concept.findMany({ where: { courseId }, orderBy: { sortOrder: "asc" } }),
    db.chapter.findMany({ where: { courseId }, orderBy: { sortOrder: "asc" } }),
    db.learningObjective.findMany({
      where: { courseId },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  return NextResponse.json({ topics, concepts, chapters, objectives });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "PROFESSOR") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { courseId } = await params;
  const body = await req.json();
  const parsed = addItemSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { type, name, code, description, number } = parsed.data;

  try {
    let item;
    switch (type) {
      case "topic":
        item = await db.topic.create({ data: { courseId, name } });
        break;
      case "concept":
        item = await db.concept.create({ data: { courseId, name } });
        break;
      case "chapter":
        item = await db.chapter.create({
          data: { courseId, name, number },
        });
        break;
      case "objective":
        item = await db.learningObjective.create({
          data: {
            courseId,
            code: code || name.slice(0, 10).toUpperCase(),
            description: description || name,
          },
        });
        break;
    }

    return NextResponse.json({ item }, { status: 201 });
  } catch (error: unknown) {
    if (
      error instanceof Error &&
      error.message.includes("Unique constraint")
    ) {
      return NextResponse.json(
        { error: "Item with this name already exists" },
        { status: 409 }
      );
    }
    throw error;
  }
}
