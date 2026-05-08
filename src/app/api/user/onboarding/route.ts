import { db } from "@/lib/db";
import { logEvent } from "@/lib/services/events";
import { logger } from "@/lib/logger";
import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { updatePreferences } from "@/lib/services/preferences";

/**
 * UX Wave 6 — Onboarding completion endpoint.
 *
 * Now accepts the wizard's full payload (legacy keys preserved for
 * backwards compat: preferredName, focusAreas, weeklyGoalHours,
 * studyStyle) plus the new W6 nested `preferences` object that maps
 * directly into the Zod schema in lib/services/preferences.ts.
 *
 * Sets User.onboardedAt and merges all preferences in a single
 * transaction.
 */

const PRISMA_RECORD_NOT_FOUND = "P2025";

interface OnboardingPayload {
  preferredName?: string;
  focusAreas?: string[];
  weeklyGoalHours?: string;
  studyStyle?: string;
  preferences?: Record<string, unknown>;
}

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = (await req.json()) as OnboardingPayload;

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
        {
          error: "Your session is no longer valid. Please sign in again.",
          code: "SESSION_USER_DELETED",
        },
        { status: 401 }
      );
    }
    throw err;
  }

  // Merge legacy onboarding inputs + new W6 preferences nested object
  // into User.preferences. The preferences service deep-merges so we
  // can safely upsert.
  const patch: Record<string, unknown> = {
    preferredName: body.preferredName,
    studyStyle: body.studyStyle,
    weeklyGoalHours: body.weeklyGoalHours,
    focusAreas: body.focusAreas,
    ...(body.preferences ?? {}),
  };

  await updatePreferences(userId, patch);

  await logEvent({
    type: "ONBOARDING_COMPLETED",
    userId: userId,
    payload: {
      preferredName: body.preferredName,
      studyStyle: body.studyStyle,
      weeklyGoalHours: body.weeklyGoalHours,
      focusAreas: body.focusAreas,
      hasPreferencesPatch: !!body.preferences,
    },
  });

  return NextResponse.json({ success: true });
}
