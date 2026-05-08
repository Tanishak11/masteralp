/**
 * Phase 17 — POST /api/professor/marketplace/listings/[listingId]/unpublish
 *
 * Soft-unpublish a listing (sets isActive=false). Adoptions remain
 * for audit. Re-publishing via a separate endpoint is a 17b feature;
 * V1 just hides from browse.
 *
 * Auth: listing's publisher or MASTERALP_STAFF.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { unpublishListing } from "@/lib/services/marketplace/publisher";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ listingId: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { listingId } = await params;
  const listing = await db.marketplaceListing.findUnique({
    where: { id: listingId },
    select: { id: true, publishedBy: true },
  });
  if (!listing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (
    listing.publishedBy !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await unpublishListing({ listingId, actorId: session.user.id });
  return NextResponse.json({ ok: true });
}
