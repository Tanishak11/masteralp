import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

/**
 * Returns the count of professors currently awaiting admin approval.
 * Polled by the admin sidebar badge.
 */
export async function GET() {
  const authResult = await requireAuth("UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;

  const count = await db.user.count({
    where: { role: "PROFESSOR", approvalStatus: "PENDING" },
  });

  return NextResponse.json({ count });
}
