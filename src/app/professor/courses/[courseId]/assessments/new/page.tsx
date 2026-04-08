import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import { AssessmentWizard } from "@/components/features/assessments/assessment-wizard";

export default async function NewAssessmentPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;

  const course = await db.course.findUnique({
    where: { id: courseId, professorId: session.user.id },
    select: { id: true, title: true, code: true },
  });

  if (!course) notFound();

  return (
    <AssessmentWizard
      courseId={course.id}
      courseName={`${course.code} — ${course.title}`}
    />
  );
}
