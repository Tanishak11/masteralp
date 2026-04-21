import { db } from "@/lib/db";
import { logEvent } from "@/lib/services/events";
import { logger } from "@/lib/logger";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";

/// Prisma "record to update not found" — happens when the JWT in the
/// browser cookie points at a user that's been deleted from the DB.
/// JWT sessions can't be invalidated server-side, so the cookie outlives
/// the user. We surface this as a dedicated 401 so the client knows to
/// redirect through /api/auth/signout instead of retrying with the same
/// stale session.
const PRISMA_RECORD_NOT_FOUND = "P2025";

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();

  try {
    await db.user.update({
      where: { id: userId },
      data: { onboardedAt: new Date() },
    });
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: string }).code === PRISMA_RECORD_NOT_FOUND
    ) {
      logger.warn("onboarding: session user no longer exists", { userId });
      return NextResponse.json(
        { error: "Your session is no longer valid. Please sign in again.", code: "SESSION_USER_DELETED" },
        { status: 401 }
      );
    }
    throw err;
  }

  await logEvent({
    type: "ONBOARDING_COMPLETED",
    userId: userId,
    payload: {
      preferredName: body.preferredName,
      studyStyle: body.studyStyle,
      weeklyGoalHours: body.weeklyGoalHours,
    },
  });

  return NextResponse.json({ success: true });
}
