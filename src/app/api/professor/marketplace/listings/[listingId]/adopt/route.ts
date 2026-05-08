/**
 * Phase 17 — POST /api/professor/marketplace/listings/[listingId]/adopt
 *
 * Clone the listing's payload into the caller's course. Body:
 * `{ adoptingCourseId }`. Idempotent on (listingId, adoptingCourseId).
 *
 * Auth: must be the professor of `adoptingCourseId`.
 */

import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { adoptListingIntoCourse } from "@/lib/services/marketplace/adopter";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  adoptingCourseId: z.string(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ listingId: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { listingId } = await params;

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid body", details: parsed.error.issues },
      { status: 400 },
    );
  }

  const adopting = await db.course.findUnique({
    where: { id: parsed.data.adoptingCourseId },
    select: { id: true, professorId: true },
  });
  if (!adopting) {
    return NextResponse.json(
      { error: "Adopting course not found" },
      { status: 404 },
    );
  }
  if (
    adopting.professorId !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    return NextResponse.json(
      { error: "You can only adopt into courses you own" },
      { status: 403 },
    );
  }

  try {
    const result = await adoptListingIntoCourse({
      listingId,
      adoptingCourseId: parsed.data.adoptingCourseId,
      adopterId: session.user.id,
    });
    return NextResponse.json({ result }, { status: result.alreadyAdopted ? 200 : 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
