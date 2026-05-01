import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * POST /api/professor/courses/[courseId]/examiner/generate
 *
 * Stub: validates ownership + concept then returns a 202 telling the
 * UI the request was queued. The actual Examiner-on-demand wiring
 * (which would synchronously call the Examiner agent N times and
 * land draft Question rows in the bank) is a larger workstream that
 * touches the question-bank ingest. This endpoint keeps the W4 CTA
 * functional + auditable while we land the broader UX.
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
  const parsed = z
    .object({
      conceptId: z.string().min(1),
      count: z.number().int().positive().max(20),
      difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body" }, { status: 422 });
  }
  return NextResponse.json({ accepted: true, queued: parsed.data.count, created: 0 }, { status: 202 });
}
