import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { logEvent } from "@/lib/services/events";
import {
  requireAuth,
  isErrorResponse,
  apiError,
  notFound,
} from "@/lib/api-utils";

// ───────────────────────────────────────────────────────────────────────────
//  POST   /api/ops/team/[id] → promote an existing user to MASTERALP_STAFF
//         Body: {} (no body required). Stores prior role in User.preferences.
//                                        prevRole for later demote.
//
//  DELETE /api/ops/team/[id] → demote a MASTERALP_STAFF user back to their
//         prior role (from User.preferences.prevRole, default STUDENT).
//
//  Both actions require MASTERALP_STAFF. Self-promote / self-demote are
//  blocked to prevent a lone staff from orphaning themselves.
// ───────────────────────────────────────────────────────────────────────────

type UserRole =
  | "STUDENT"
  | "PROFESSOR"
  | "TEACHING_ASSISTANT"
  | "UNIVERSITY_ADMIN"
  | "MASTERALP_STAFF";

async function loadTarget(id: string) {
  return db.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      role: true,
      preferences: true,
    },
  });
}

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { id } = await params;
  if (!id) return apiError("Missing user id", 400);
  if (id === userId) {
    return apiError("You are already staff.", 400);
  }

  const target = await loadTarget(id);
  if (!target) return notFound("User not found");
  if (target.role === "MASTERALP_STAFF") {
    return apiError("User is already MasterAlp staff.", 409);
  }

  const prefs =
    (target.preferences && typeof target.preferences === "object"
      ? (target.preferences as Record<string, unknown>)
      : {});
  const updatedPrefs = {
    ...prefs,
    prevRole: target.role,
  };

  await db.user.update({
    where: { id },
    data: {
      role: "MASTERALP_STAFF",
      preferences: updatedPrefs as unknown as object,
    },
  });

  logger.warn("ops staff granted", {
    actorId: userId,
    targetId: target.id,
    targetEmail: target.email,
    previousRole: target.role,
  });
  await logEvent({
    type: "USER_STAFF_GRANTED",
    userId,
    payload: {
      targetId: target.id,
      targetEmail: target.email,
      previousRole: target.role,
    },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { id } = await params;
  if (!id) return apiError("Missing user id", 400);
  if (id === userId) {
    return apiError("You cannot demote yourself. Ask a teammate.", 400);
  }

  const target = await loadTarget(id);
  if (!target) return notFound("User not found");
  if (target.role !== "MASTERALP_STAFF") {
    return apiError("User is not MasterAlp staff.", 409);
  }

  const prefs =
    (target.preferences && typeof target.preferences === "object"
      ? (target.preferences as Record<string, unknown>)
      : {});
  const fallback = (prefs.prevRole as UserRole | undefined) ?? "STUDENT";
  const nextRole: UserRole =
    fallback === "MASTERALP_STAFF" ? "STUDENT" : fallback;

  // Clear prevRole so a future promote/demote cycle doesn't keep a stale
  // pointer.
  const { prevRole: _removed, ...keptPrefs } = prefs as Record<string, unknown>;
  void _removed;

  await db.user.update({
    where: { id },
    data: {
      role: nextRole,
      preferences: keptPrefs as unknown as object,
    },
  });

  logger.warn("ops staff revoked", {
    actorId: userId,
    targetId: target.id,
    targetEmail: target.email,
    nextRole,
  });
  await logEvent({
    type: "USER_STAFF_REVOKED",
    userId,
    payload: {
      targetId: target.id,
      targetEmail: target.email,
      nextRole,
    },
  });

  return NextResponse.json({ ok: true, nextRole });
}
