import { NextResponse } from "next/server";
import { z } from "zod/v4";
import crypto from "node:crypto";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

const bodySchema = z.object({
  realIdHash: z.string().min(1),
  anonId: z.string().min(1).optional(),
});

/**
 * POST /api/professor/courses/[courseId]/at-risk/deanonymize
 *
 * Master-plan §20.1: Class Brain anonymizes students until the
 * professor explicitly reveals them. We mirror the cohort snapshot's
 * hash function (SHA-256 of `courseId + studentId`), look up the
 * matching enrollment, and return name + email. The reveal fires a
 * structured audit log so university admins can see the action.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { courseId } = await params;
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true },
  });
  if (!course) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (
    course.professorId !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body" }, { status: 422 });
  }

  // Re-hash every enrolled student and find the match.
  const enrollments = await db.enrollment.findMany({
    where: { courseId, status: "APPROVED" },
    select: {
      student: { select: { id: true, name: true, email: true } },
    },
  });
  const match = enrollments.find((e) => {
    const h = crypto
      .createHash("sha256")
      .update(`${courseId}::${e.student.id}`)
      .digest("hex");
    return h === parsed.data.realIdHash;
  });
  if (!match) return NextResponse.json({ error: "no match" }, { status: 404 });

  // Audit. Best-effort.
  try {
    await db.learningEvent.create({
      data: {
        userId: match.student.id,
        courseId,
        type: "RESPONSE_ANSWERED",
        payload: {
          kind: "professor_deanonymize",
          courseId,
          revealedBy: session.user.id,
          revealedByEmail: session.user.email,
          anonId: parsed.data.anonId ?? null,
        } as never,
      },
    });
  } catch (err) {
    logger.warn("deanonymize audit failed", { error: err instanceof Error ? err.message : String(err) });
  }

  return NextResponse.json({ name: match.student.name, email: match.student.email });
}
