import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getTutorAgent } from "@/lib/agents/definitions/tutors";
import { TutorChat } from "@/components/features/mastery-path/tutor/TutorChat";

type Props = { params: Promise<{ courseId: string; mode: string }> };

export default async function TutorModePage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId, mode } = await params;
  const agent = getTutorAgent(mode);
  if (!agent) notFound();

  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrollment) notFound();

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-xl font-semibold">{agent.label}</h1>
      </div>
      <TutorChat mode={mode} agentLabel={agent.label} courseId={enrollment.courseId} />
    </div>
  );
}
