import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ModePillRow } from "@/components/features/tutor/ModePillRow";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

type Props = { params: Promise<{ courseId: string }> };

/**
 * UX Wave 2 — tutor entry surface.
 *
 * Replaces the old card grid with a horizontal mode-pill rail (six
 * tutor modes + Auto). Auto routes through the Tactician picker (V1
 * fallback: routes to /lost so the agent learns where the student
 * stuck before doing anything heavy).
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

  return (
    <div className="space-y-6">
      <header className="flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Tutor · {enrollment.course.title}
          </p>
          <h1 className="page-title">Pick the kind of help you need</h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Atlas grounds every answer in your course's materials. Citations
            open the source chunk in a side-sheet. Try <span className="font-semibold text-spark">Auto</span> if you'd rather
            Atlas pick the mode for you.
          </p>
        </div>
        <AtlasMascot pose="encouraging" size={88} accessory="pointer" animate />
      </header>

      <ModePillRow courseId={enrollment.courseId} />
    </div>
  );
}
