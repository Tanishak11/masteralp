import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { listGroupsForProfessor } from "@/lib/services/assignments";
import { APPROVED_ONLY } from "@/lib/enrollment-filters";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { GroupsManager } from "@/components/features/assignments/groups-manager";
import { ArrowLeft } from "lucide-react";

export default async function AssignmentGroupsPage({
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

  const [groups, enrolled] = await Promise.all([
    listGroupsForProfessor(assignmentId, session.user.id),
    db.enrollment.findMany({
      where: { courseId, ...APPROVED_ONLY },
      include: {
        student: { select: { id: true, name: true, email: true } },
      },
      orderBy: { student: { name: "asc" } },
    }),
  ]);

  const enrolledStudents = enrolled.map((e) => ({
    id: e.student.id,
    name: e.student.name,
    email: e.student.email,
  }));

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
        title={`Groups · ${a.title}`}
        description={
          a.groupCreationMode === "SELF_ASSIGN"
            ? "Students join with codes. Share the codes below."
            : a.groupCreationMode === "AUTO_GENERATED"
              ? "Click the Generate button to split enrolled students into groups."
              : "Pick students and create groups manually."
        }
      />
      <GroupsManager
        courseId={courseId}
        assignmentId={assignmentId}
        mode={a.mode}
        groupCreationMode={a.groupCreationMode}
        initialGroups={groups}
        enrolledStudents={enrolledStudents}
      />
    </div>
  );
}
