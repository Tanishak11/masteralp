/**
 * Phase 17 — POST /api/professor/courses/[courseId]/marketplace/publish
 *
 * Publish a frozen export of this course's question bank or concept
 * graph to the marketplace. Body: `{ kind, questionBankId?, title,
 * description?, tags? }`.
 *
 * Auth: course's professor or MASTERALP_STAFF.
 */

import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { publishCourseAsListing } from "@/lib/services/marketplace/publisher";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  kind: z.enum(["QUESTION_BANK", "CONCEPT_GRAPH"]),
  questionBankId: z.string().optional(),
  title: z.string().min(3).max(200),
  description: z.string().max(2000).optional(),
  tags: z.array(z.string().min(1).max(40)).max(10).optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { courseId } = await params;

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid body", details: parsed.error.issues },
      { status: 400 },
    );
  }

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true },
  });
  if (!course) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (
    course.professorId !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (parsed.data.kind === "QUESTION_BANK") {
    if (!parsed.data.questionBankId) {
      return NextResponse.json(
        { error: "questionBankId required for QUESTION_BANK" },
        { status: 400 },
      );
    }
    // Verify the bank belongs to the course (defense in depth).
    const bank = await db.questionBank.findUnique({
      where: { id: parsed.data.questionBankId },
      select: { id: true, courseId: true },
    });
    if (!bank || bank.courseId !== courseId) {
      return NextResponse.json(
        { error: "Question bank does not belong to this course" },
        { status: 400 },
      );
    }
  }

  try {
    const result = await publishCourseAsListing({
      courseId,
      publisherId: session.user.id,
      kind: parsed.data.kind,
      questionBankId: parsed.data.questionBankId,
      title: parsed.data.title,
      description: parsed.data.description,
      tags: parsed.data.tags,
    });
    return NextResponse.json({ result }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
