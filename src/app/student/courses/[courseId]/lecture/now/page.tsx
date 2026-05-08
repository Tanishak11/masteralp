import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import { LectureNowClient } from "@/components/features/student/lecture/LectureNowClient";

export const dynamic = "force-dynamic";

export default async function StudentLectureNowPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;

  // Verify enrollment.
  const enrollment = await db.enrollment.findFirst({
    where: { courseId, studentId: session.user.id, status: "APPROVED" },
    select: { id: true },
  });
  if (!enrollment) notFound();

  return <LectureNowClient courseId={courseId} />;
}
