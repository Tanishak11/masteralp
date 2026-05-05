import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { listSubmissionsForProfessor } from "@/lib/services/assignments";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { SubmissionsList } from "@/components/features/assignments/submissions-list";
import { ArrowLeft } from "lucide-react";

export default async function AssignmentSubmissionsPage({
  params,
}: {
  params: Promise<{ courseId: string; assignmentId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { courseId, assignmentId } = await params;

  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: { course: { select: { professorId: true } } },
  });
  if (!a || a.courseId !== courseId) notFound();
  if (a.course.professorId !== session.user.id) notFound();

  const data = await listSubmissionsForProfessor(assignmentId, session.user.id);

  return (
    <div className="space-y-6">
      <Button
        asChild
        variant="ghost"
        size="sm"
        className="-ml-2 h-7 text-muted-foreground"
      >
        <Link
          href={`/professor/courses/${courseId}/assignments/${assignmentId}`}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to assignment
        </Link>
      </Button>
      <PageHeader
        title={`Submissions · ${a.title}`}
        description="Click Generate quiz on a submission to create a draft assessment for the class."
      />
      <SubmissionsList
        courseId={courseId}
        assignmentId={assignmentId}
        submissions={data.submissions}
        missingGroups={data.missingGroups}
        missingStudents={data.missingStudents}
        mode={a.mode}
      />
    </div>
  );
}
