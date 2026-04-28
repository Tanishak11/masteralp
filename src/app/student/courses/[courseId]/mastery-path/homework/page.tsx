import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/layout/page-header";
import { HomeworkClient } from "@/components/features/mastery-path/homework/HomeworkClient";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

export default async function HomeworkPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: {
      courseId: true,
      course: { select: { title: true, code: true } },
    },
  });
  if (!enrollment) notFound();

  const concepts = await db.concept.findMany({
    where: { courseId },
    select: { id: true, name: true },
    orderBy: { sortOrder: "asc" },
  });

  return (
    <div className="container mx-auto space-y-6 py-8">
      <PageHeader
        title="Photograph your homework"
        description={`Upload a photo of each problem you tried for ${enrollment.course.code}. Atlas diagnoses line by line, tags each line with a course concept, and routes weak spots back into your study plan.`}
      />
      <HomeworkClient courseId={courseId} concepts={concepts} />
    </div>
  );
}
