import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  requireAuth,
  isErrorResponse,
  forbidden,
  notFound,
} from "@/lib/api-utils";
import { acceptWhisperCard } from "@/lib/services/lecture/orchestrator";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  {
    params,
  }: {
    params: Promise<{ courseId: string; sessionId: string; cardId: string }>;
  },
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId, session } = authResult;
  const role = session.user.role;

  const { courseId, sessionId, cardId } = await params;
  const card = await db.lectureWhisperCard.findUnique({
    where: { id: cardId },
    select: {
      id: true,
      sessionId: true,
      session: { select: { courseId: true, professorId: true } },
    },
  });
  if (!card || card.sessionId !== sessionId || card.session.courseId !== courseId) {
    return notFound("Card not found");
  }
  if (card.session.professorId !== userId && role !== "MASTERALP_STAFF") {
    return forbidden("Only the session's professor can accept");
  }

  await acceptWhisperCard({ cardId, professorId: userId });
  return NextResponse.json({ ok: true });
}
