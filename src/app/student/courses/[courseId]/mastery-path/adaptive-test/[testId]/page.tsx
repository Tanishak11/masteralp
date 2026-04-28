import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { readSnapshot } from "@/lib/services/adaptive-test";
import { AdaptiveTestPlayer } from "@/components/features/mastery-path/adaptive-test/AdaptiveTestPlayer";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string; testId: string }> };

export default async function AdaptiveTestPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId, testId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrollment) notFound();

  const snapshot = await readSnapshot(testId, session.user.id);
  if (!snapshot) notFound();

  const exitHref = `/student/courses/${courseId}/mastery-path/today`;

  return (
    <div className="container mx-auto py-8">
      <AdaptiveTestPlayer
        initialSnapshot={snapshot}
        testId={testId}
        exitHref={exitHref}
      />
    </div>
  );
}
