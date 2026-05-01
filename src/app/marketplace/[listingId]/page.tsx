/**
 * Phase 17 — /marketplace/[listingId] detail.
 *
 * Server component fetches the listing + sets up the AdoptDialog with
 * the caller's available adopting courses (any course they own).
 */

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { AdoptDialog } from "@/components/features/marketplace/AdoptDialog";
import { PayloadPreview } from "@/components/features/marketplace/PayloadPreview";

export const dynamic = "force-dynamic";

export default async function ListingDetailPage({
  params,
}: {
  params: Promise<{ listingId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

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
  if (!listing) notFound();

  const isOwn = listing.publishedBy === session.user.id;

  // Adopting courses: any course this user owns (PROFESSOR / STAFF).
  const myCourses = await db.course.findMany({
    where: {
      OR: [
        { professorId: session.user.id },
        ...(session.user.role === "MASTERALP_STAFF" ? [{}] : []),
      ],
    },
    select: { id: true, title: true, code: true },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });

  const payload = listing.payload as {
    sourceCourseCode?: string;
    sourceCourseTitle?: string;
  };

  return (
    <div className="max-w-4xl mx-auto py-8 space-y-6 px-4">
      <div>
        <div className="flex items-center gap-2 mb-2">
          <span className="px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide rounded bg-muted text-foreground/80">
            {listing.kind === "QUESTION_BANK" ? "Question bank" : "Concept graph"}
          </span>
          {!listing.isActive ? (
            <span className="px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide rounded bg-amber-500/15 text-amber-600">
              Unpublished
            </span>
          ) : null}
          <span className="text-[10px] text-muted-foreground tabular-nums">
            {listing._count.adoptions} adoption{listing._count.adoptions === 1 ? "" : "s"}
          </span>
        </div>
        <h1 className="text-2xl font-semibold">{listing.title}</h1>
        {listing.description ? (
          <p className="text-sm text-muted-foreground mt-2">{listing.description}</p>
        ) : null}
        <p className="text-xs text-muted-foreground mt-3">
          Published by{" "}
          <span className="text-foreground font-medium">{listing.publisher.name}</span>
          {listing.publisher.university
            ? ` · ${listing.publisher.university.name}`
            : ""}{" "}
          · Source course{" "}
          <span className="text-foreground">{payload.sourceCourseCode}</span>{" "}
          {payload.sourceCourseTitle}
        </p>
      </div>

      <PayloadPreview kind={listing.kind} payload={listing.payload} />

      {!isOwn && listing.isActive ? (
        <AdoptDialog
          listingId={listing.id}
          listingKind={listing.kind}
          listingTitle={listing.title}
          courses={myCourses.map((c) => ({ id: c.id, label: `${c.code} · ${c.title}` }))}
        />
      ) : isOwn ? (
        <div className="rounded-md border border-dashed border-border p-4 text-xs text-muted-foreground">
          You published this listing.
        </div>
      ) : null}
    </div>
  );
}
