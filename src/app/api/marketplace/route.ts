/**
 * Phase 17 — GET /api/marketplace
 *
 * List active marketplace listings. Filters: kind, q (text search),
 * tag. Sorts publishedAt DESC (V1; adoption-count + efficacy ranking
 * is a 17b enhancement once we have data).
 *
 * Auth: any authenticated user. Browsing is open across institutions —
 * adoption requires a course you own.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import type { MarketplaceListingView } from "@/lib/types/marketplace";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 24;

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const kind = url.searchParams.get("kind");
  const q = (url.searchParams.get("q") ?? "").trim();
  const tag = url.searchParams.get("tag");

  const listings = await db.marketplaceListing.findMany({
    where: {
      isActive: true,
      ...(kind === "QUESTION_BANK" || kind === "CONCEPT_GRAPH"
        ? { kind }
        : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { description: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(tag ? { tags: { has: tag } } : {}),
    },
    orderBy: { publishedAt: "desc" },
    take: PAGE_SIZE,
    select: {
      id: true,
      kind: true,
      title: true,
      description: true,
      tags: true,
      publishedAt: true,
      payload: true,
      publisher: {
        select: {
          name: true,
          university: { select: { name: true } },
        },
      },
      _count: { select: { adoptions: true } },
    },
  });

  const views: MarketplaceListingView[] = listings.map((l) => {
    const payload = l.payload as {
      sourceCourseCode?: string;
      sourceCourseTitle?: string;
      questions?: unknown[];
      concepts?: unknown[];
      prerequisites?: unknown[];
    };
    return {
      id: l.id,
      kind: l.kind,
      title: l.title,
      description: l.description,
      tags: l.tags,
      publishedAt: l.publishedAt.toISOString(),
      publisherName: l.publisher.name,
      publisherUniversity: l.publisher.university?.name ?? null,
      sourceCourseCode: payload.sourceCourseCode ?? "?",
      sourceCourseTitle: payload.sourceCourseTitle ?? "?",
      adoptionCount: l._count.adoptions,
      stats: {
        questionCount: Array.isArray(payload.questions)
          ? payload.questions.length
          : undefined,
        conceptCount: Array.isArray(payload.concepts)
          ? payload.concepts.length
          : undefined,
        prerequisiteCount: Array.isArray(payload.prerequisites)
          ? payload.prerequisites.length
          : undefined,
      },
    };
  });

  return NextResponse.json({ listings: views });
}
