/**
 * Phase 15 — Universal Links review queue (per-course).
 *
 * Lists every borderline UniversalConceptLink for this course (the ones
 * the auto-linker queued because cosine fell into [REVIEW_THRESHOLD,
 * AUTO_LINK_THRESHOLD)). Professor confirms or rejects each one.
 *
 * Auth: must be the course's professor or MASTERALP_STAFF.
 */

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import { UniversalLinkReviewQueue } from "@/components/features/professor/UniversalLinkReviewQueue";

export const dynamic = "force-dynamic";

export default async function CourseUniversalLinksPage({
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

  const pendingLinks = await db.universalConceptLink.findMany({
    where: {
      reviewedAt: null,
      source: "embedding",
      concept: { courseId },
    },
    orderBy: { mappingConfidence: "desc" },
    select: {
      id: true,
      mappingConfidence: true,
      createdAt: true,
      concept: {
        select: { id: true, name: true },
      },
      universalConcept: {
        select: {
          id: true,
          name: true,
          description: true,
          links: {
            where: { conceptId: { not: undefined } },
            select: {
              concept: {
                select: {
                  name: true,
                  course: { select: { title: true, code: true } },
                },
              },
            },
            take: 5,
          },
        },
      },
    },
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Universal Concept Links</h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Borderline links the auto-linker flagged for your review.
          Confirming a link tells Atlas that this course&rsquo;s concept
          matches the universal concept — students who mastered it
          elsewhere will skip warm-up here. Rejecting deletes the link;
          the next nightly pass mints a fresh universal for the concept.
        </p>
      </div>

      <UniversalLinkReviewQueue
        courseId={courseId}
        initialLinks={pendingLinks.map((l) => ({
          id: l.id,
          mappingConfidence: l.mappingConfidence,
          createdAt: l.createdAt.toISOString(),
          concept: { id: l.concept.id, name: l.concept.name },
          universalConcept: {
            id: l.universalConcept.id,
            name: l.universalConcept.name,
            description: l.universalConcept.description,
            siblingConcepts: l.universalConcept.links.map((s) => ({
              name: s.concept.name,
              courseTitle: s.concept.course.title,
              courseCode: s.concept.course.code,
            })),
          },
        }))}
      />
    </div>
  );
}
