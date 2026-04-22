import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  requireAuth,
  isErrorResponse,
  apiError,
  notFound,
} from "@/lib/api-utils";

/**
 * GET /api/ops/team/resolve?email=foo@bar — look up a user id by email.
 * Used by the team promote form to avoid juggling ids in the UI.
 */
export async function GET(req: Request) {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;

  const url = new URL(req.url);
  const email = url.searchParams.get("email")?.trim().toLowerCase();
  if (!email) return apiError("Missing email", 400);

  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true, deletedAt: true },
  });
  if (!user) return notFound("No user with that email");
  if (user.deletedAt) {
    return apiError("User is archived; restore them first.", 409);
  }
  return NextResponse.json(user);
}
