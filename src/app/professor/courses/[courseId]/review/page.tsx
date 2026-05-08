import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  listMaterialCandidates,
  listQuestionCandidates,
  reviewQueueSummary,
} from "@/lib/services/materials-growth";
import { findAdoptableConcepts } from "@/lib/services/cross-course-pollination";
import { ReviewQueueClient } from "@/components/features/professor/review/ReviewQueueClient";
import { PageHeader } from "@/components/layout/page-header";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

export default async function ReviewQueuePage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true, title: true, code: true },
  });
  if (!course) notFound();
  if (
    course.professorId !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    redirect(`/professor/courses/${courseId}`);
  }

  const [summary, materials, questions, adoptionInvites] = await Promise.all([
    reviewQueueSummary(courseId),
    listMaterialCandidates(courseId),
    listQuestionCandidates(courseId),
    findAdoptableConcepts(courseId),
  ]);

  return (
    <div className="container mx-auto space-y-6 py-8">
      <PageHeader
        title="Review queue"
        description={`Promote-to-material and promote-to-question candidates for ${course.code} — ${course.title}.`}
      />
      <ReviewQueueClient
        courseId={courseId}
        initialData={{
          summary,
          materials: materials.map((m) => ({
            ...m,
            createdAt: m.createdAt.toISOString(),
          })),
          questions: questions.map((q) => ({
            id: q.id,
            conceptId: q.conceptId,
            concept: q.concept,
            draftQuestion: q.draftQuestion as {
              questionText?: string;
              options?: string[] | null;
              answerKey?: { kind: string; value: number | string };
              rubric?: string[];
            },
            criticVerdict: q.criticVerdict as {
              verdict: string;
              confidence: number;
              summary: string;
            } | null,
            irtSeed: q.irtSeed as {
              irtDifficulty: number;
              irtDiscrimination: number;
              responseCount: number;
            } | null,
            responseCount: q.responseCount,
            lowPriorCorrectCount: q.lowPriorCorrectCount,
            createdAt: q.createdAt.toISOString(),
          })),
          adoptionInvites,
        }}
      />
    </div>
  );
}
