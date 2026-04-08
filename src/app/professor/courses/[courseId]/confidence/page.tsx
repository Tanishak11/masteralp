import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { getConfidenceAnalytics, getCourseAnalytics } from "@/lib/services/analytics";
import { ConfidenceBreakdown } from "@/components/features/analytics/confidence-breakdown";

export default async function CourseConfidencePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: session.user.id },
    select: { id: true, title: true, code: true, term: true },
  });

  if (!course) notFound();

  const [conceptData, analytics] = await Promise.all([
    getConfidenceAnalytics(courseId),
    getCourseAnalytics(courseId),
  ]);

  return (
    <>
      <PageHeader
        title="Confidence analytics"
        description={`${course.code} · ${course.term} — understanding beyond correct/incorrect.`}
      />

      <ConfidenceBreakdown
        data={conceptData}
        courseWide={analytics.confidenceSignals}
      />
    </>
  );
}
