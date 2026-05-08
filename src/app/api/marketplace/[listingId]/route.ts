/**
 * Phase 17 — GET /api/marketplace/[listingId]
 *
 * Listing detail. Returns the full payload + publisher info +
 * adoption count. Used by the listing-detail page to render the
 * preview before adoption.
 *
 * Auth: any authenticated user. Inactive listings still resolve so
 * the publisher can preview their own unpublished work.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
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
    select: {
      id: true,
      kind: true,
      title: true,
      description: true,
      tags: true,
      payload: true,
      isActive: true,
      publishedAt: true,
      publishedBy: true,
      publisher: {
        select: {
          name: true,
          university: { select: { name: true } },
        },
      },
      _count: { select: { adoptions: true } },
    },
  });
  if (!listing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    listing: {
      id: listing.id,
      kind: listing.kind,
      title: listing.title,
      description: listing.description,
      tags: listing.tags,
      payload: listing.payload,
      isActive: listing.isActive,
      publishedAt: listing.publishedAt.toISOString(),
      publisherName: listing.publisher.name,
      publisherUniversity: listing.publisher.university?.name ?? null,
      adoptionCount: listing._count.adoptions,
      isOwn: listing.publishedBy === session.user.id,
    },
  });
}
