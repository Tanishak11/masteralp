import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod/v4";

const createCourseSchema = z.object({
  title: z.string().min(1),
  code: z.string().min(1),
  term: z.string().min(1),
  description: z.string().optional(),
});

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const courses = await db.course.findMany({
    where:
      session.user.role === "PROFESSOR"
        ? { professorId: session.user.id }
        : session.user.role === "STUDENT"
        ? { enrollments: { some: { studentId: session.user.id } } }
        : {},
    include: {
      _count: { select: { enrollments: true, assessments: true } },
      professor: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ courses });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "PROFESSOR") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = createCourseSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const universityId = session.user.universityId;
  if (!universityId) {
    return NextResponse.json(
      { error: "No university associated" },
      { status: 400 }
    );
  }

  try {
    const course = await db.course.create({
      data: {
        ...parsed.data,
        professorId: session.user.id,
        universityId,
      },
    });

    return NextResponse.json({ course }, { status: 201 });
  } catch (err: unknown) {
    const prismaError = err as { code?: string };
    if (prismaError.code === "P2003") {
      return NextResponse.json(
        { error: "Session is stale — please log out and log back in" },
        { status: 401 }
      );
    }
    if (prismaError.code === "P2002") {
      return NextResponse.json(
        { error: "A course with this code and term already exists" },
        { status: 409 }
      );
    }
    console.error("Failed to create course:", err);
    return NextResponse.json(
      { error: "Failed to create course" },
      { status: 500 }
    );
  }
}
