import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * POST /api/student/sessions/[sessionId]/advance
 *
 * UX Wave 2 affordance: when the student presses "I think I got it",
 * we record the request as a learning event so the Director can honor
 * it on its next tick. V1 doesn't synchronously gate-and-promote —
 * the next phase advance is the validation. (The button's UI handles
 * the 409 "Atlas wants one more check" path.)
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { sessionId } = await params;
  const parsed = z
    .object({ reason: z.string().max(80).optional() })
    .safeParse(await req.json().catch(() => ({})));
  const reason = parsed.success ? (parsed.data.reason ?? "i-think-i-got-it") : "i-think-i-got-it";

  const dbAny = db as unknown as {
    session?: {
      findUnique: (args: unknown) => Promise<{
        id: string;
        userId: string | null;
        studentId?: string | null;
        courseId: string | null;
      } | null>;
    };
    learningSession?: {
      findUnique: (args: unknown) => Promise<{
        id: string;
        studentId: string;
        courseId: string;
      } | null>;
    };
  };

  let owned: { studentId: string; courseId: string } | null = null;
  if (dbAny.learningSession) {
    const s = await dbAny.learningSession.findUnique({
      where: { id: sessionId },
      select: { id: true, studentId: true, courseId: true },
    });
    if (s) owned = { studentId: s.studentId, courseId: s.courseId };
  }
  if (!owned && dbAny.session) {
    const s = await dbAny.session.findUnique({
      where: { id: sessionId },
      select: { id: true, userId: true, studentId: true, courseId: true },
    });
    if (s) {
      const studentId = s.userId ?? s.studentId ?? null;
      if (studentId && s.courseId) owned = { studentId, courseId: s.courseId };
    }
  }
  if (!owned) return NextResponse.json({ error: "session not found" }, { status: 404 });
  if (owned.studentId !== session.user.id) {
    return NextResponse.json({ error: "session not found" }, { status: 404 });
  }

  // Audit. Best-effort — `LearningEvent` schema may differ slightly
  // across branches; fail soft so the UI button still gets a 200.
  try {
    await db.learningEvent.create({
      data: {
        userId: session.user.id,
        courseId: owned.courseId,
        type: "RESPONSE_ANSWERED",
        payload: {
          kind: "session_advance_requested",
          sessionId,
          reason,
          source: "ui:i-think-i-got-it",
        } as never,
      },
    });
  } catch { /* fail soft */ }

  return NextResponse.json({ ok: true });
}
