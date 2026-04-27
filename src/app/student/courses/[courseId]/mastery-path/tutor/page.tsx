import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { TutorCardGrid } from "@/components/features/mastery-path/tutor/TutorCardGrid";

type Props = { params: Promise<{ courseId: string }> };

export default async function TutorPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrollment) notFound();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Tutor</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Pick the kind of help you need. Atlas grounds every answer in your course&apos;s materials.
        </p>
      </div>
      <TutorCardGrid courseId={enrollment.courseId} />
    </div>
  );
}
