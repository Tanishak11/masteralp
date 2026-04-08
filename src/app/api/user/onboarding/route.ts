import { db } from "@/lib/db";
import { logEvent } from "@/lib/services/events";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();

  await db.user.update({
    where: { id: userId },
    data: {
      onboardedAt: new Date(),
    },
  });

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
