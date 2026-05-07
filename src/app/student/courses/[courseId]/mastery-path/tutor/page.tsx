import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ModePillRow } from "@/components/features/tutor/ModePillRow";
import { TutorChat } from "@/components/features/mastery-path/tutor/TutorChat";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { getTutorAgent } from "@/lib/agents/definitions/tutors";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Tutor entry surface — master Atlas chat by default.
 *
 * Atlas (the master tutor) is the first thing the student sees: a chat
 * surface that can answer anything course-related, ground subject-matter
 * questions in materials, and dispatch artifact creation (study guides,
 * quizzes) into their dedicated renderers.
 *
 * The six structured modes (Explain, Lost, Quiz, Homework, Cram, Guide)
 * still live below as quick access — they remain the right tool when the
 * student knows the shape of what they want.
 */
export default async function TutorPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true, course: { select: { title: true } } },
  });
  if (!enrollment) notFound();

  const masterAgent = getTutorAgent("master");
  if (!masterAgent) notFound();

  return (
    <div className="space-y-6">
      <header className="flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Tutor · {enrollment.course.title}
          </p>
          <h1 className="page-title">Ask Atlas anything</h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Atlas grounds course-content answers in your professor's
            materials and can build study guides or quizzes on demand. For
            a focused surface, pick a mode below.
          </p>
        </div>
        <AtlasMascot pose="encouraging" size={88} accessory="pointer" animate />
      </header>

      <TutorChat
        mode="master"
        agentLabel={masterAgent.label}
        courseId={enrollment.courseId}
      />

      <section className="space-y-3">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
          Or pick a focused mode
        </h2>
        <ModePillRow courseId={enrollment.courseId} />
      </section>
    </div>
  );
}
