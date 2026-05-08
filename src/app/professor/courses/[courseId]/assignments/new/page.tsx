import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/layout/page-header";
import { CreateAssignmentForm } from "@/components/features/assignments/create-assignment-form";

export default async function NewAssignmentPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { courseId } = await params;

  const course = await db.course.findUnique({
    where: { id: courseId, professorId: session.user.id },
    select: { id: true },
  });
  if (!course) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title="New assignment"
        description="Set up the basics — you can edit instructions, attach files, and manage groups after."
      />
      <CreateAssignmentForm courseId={courseId} />
    </div>
  );
}
