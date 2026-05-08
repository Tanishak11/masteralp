/**
 * Phase 17 — /professor/courses/[courseId]/marketplace
 *
 * Two-section page:
 *   1. Existing listings published from this course (with unpublish button).
 *   2. "Publish new" form (kind picker, question-bank picker if QUESTION_BANK,
 *      title / description / tags).
 *
 * Auth: course's professor or MASTERALP_STAFF.
 */

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import { PublishForm } from "@/components/features/marketplace/PublishForm";
import { MyListingsTable } from "@/components/features/marketplace/MyListingsTable";

export const dynamic = "force-dynamic";

export default async function CourseMarketplacePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true, title: true },
  });
  if (!course) notFound();
  if (
    course.professorId !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    notFound();
  }

  const [listings, banks, conceptCount] = await Promise.all([
    db.marketplaceListing.findMany({
      where: { courseId },
      orderBy: { publishedAt: "desc" },
      select: {
        id: true,
        kind: true,
        title: true,
        publishedAt: true,
        isActive: true,
        _count: { select: { adoptions: true } },
      },
    }),
    db.questionBank.findMany({
      where: { courseId },
      select: { id: true, name: true, _count: { select: { entries: true } } },
      orderBy: { createdAt: "desc" },
    }),
    db.concept.count({ where: { courseId } }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Marketplace</h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Publish a frozen export of this course&rsquo;s question bank or
          concept graph so other professors can adopt it.
          Adoptions clone — your edits don&rsquo;t propagate after publish.
        </p>
      </div>

      <MyListingsTable
        listings={listings.map((l) => ({
          id: l.id,
          kind: l.kind,
          title: l.title,
          publishedAt: l.publishedAt.toISOString(),
          isActive: l.isActive,
          adoptionCount: l._count.adoptions,
        }))}
      />

      <PublishForm
        courseId={courseId}
        questionBanks={banks.map((b) => ({
          id: b.id,
          label: `${b.name} · ${b._count.entries} questions`,
          empty: b._count.entries === 0,
        }))}
        conceptCount={conceptCount}
      />
    </div>
  );
}
