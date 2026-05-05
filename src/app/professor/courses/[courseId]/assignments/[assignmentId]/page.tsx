import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EditAssignmentForm } from "@/components/features/assignments/edit-assignment-form";
import { Users, ClipboardList, ArrowLeft } from "lucide-react";

export default async function ProfessorAssignmentDetailPage({
  params,
}: {
  params: Promise<{ courseId: string; assignmentId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { courseId, assignmentId } = await params;

  const a = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: { select: { id: true, professorId: true } },
      instructionsMaterial: {
        select: {
          id: true,
          title: true,
          originalFileName: true,
          fileSize: true,
          processingStatus: true,
          analysisStatus: true,
          insight: { select: { shortSummary: true } },
        },
      },
    },
  });
  if (!a || a.courseId !== courseId) notFound();
  if (a.course.professorId !== session.user.id) notFound();

  return (
    <div className="space-y-6">
      <Button
        asChild
        variant="ghost"
        size="sm"
        className="-ml-2 h-7 text-muted-foreground"
      >
        <Link href={`/professor/courses/${courseId}/assignments`}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to assignments
        </Link>
      </Button>
      <PageHeader title={a.title} description="Edit details, attach files, and configure behavior.">
        <Button asChild variant="outline">
          <Link
            href={`/professor/courses/${courseId}/assignments/${assignmentId}/groups`}
          >
            <Users className="h-4 w-4" />
            Groups
          </Link>
        </Button>
        <Button asChild>
          <Link
            href={`/professor/courses/${courseId}/assignments/${assignmentId}/submissions`}
          >
            <ClipboardList className="h-4 w-4" />
            Submissions
          </Link>
        </Button>
      </PageHeader>
      <EditAssignmentForm
        assignment={{
          id: a.id,
          courseId: a.courseId,
          title: a.title,
          instructionsText: a.instructionsText,
          dueAt: a.dueAt?.toISOString() ?? null,
          status: a.status,
          mode: a.mode,
          groupCreationMode: a.groupCreationMode,
          maxGroupSize: a.maxGroupSize,
          submissionsLocked: a.submissionsLocked,
          chatEnabled: a.chatEnabled,
          instructionMaterialVisibleToStudents:
            a.instructionMaterialVisibleToStudents,
          instructionsMaterial: a.instructionsMaterial
            ? {
                id: a.instructionsMaterial.id,
                title: a.instructionsMaterial.title,
                originalFileName: a.instructionsMaterial.originalFileName,
                fileSize: a.instructionsMaterial.fileSize,
                processingStatus: a.instructionsMaterial.processingStatus,
                analysisStatus: a.instructionsMaterial.analysisStatus,
                insight: a.instructionsMaterial.insight,
              }
            : null,
        }}
      />
    </div>
  );
}
