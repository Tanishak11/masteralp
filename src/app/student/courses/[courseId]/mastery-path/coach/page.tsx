import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Coach — STUB (P1).
 *
 * The Learner Profile (Pillar 4 + 8) — rhythms, patterns, calibration
 * chart, editable AgentMemory, emotional-tone setting — lands in P22.
 *
 * Until then, the editable "What Atlas knows about me" view at
 * `/memory` is the closest existing surface. Coach will absorb it.
 */
export default async function CoachPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrollment) notFound();

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <p className="text-[var(--type-body-sm,14px)] uppercase tracking-[0.18em] text-muted-foreground">
        Coach
      </p>
      <h1 className="text-[var(--type-hero,32px)] font-medium tracking-tight">
        Your Learner Profile is on its way.
      </h1>
      <p className="max-w-md text-balance text-muted-foreground">
        Rhythms, patterns, calibration over time, your editable Atlas memory,
        and how you want Atlas to talk to you — all in one place.
      </p>
      <Link
        href={`/student/courses/${courseId}/mastery-path/memory`}
        className="mt-4 text-sm underline underline-offset-4 hover:text-foreground"
      >
        For now: see What Atlas knows ›
      </Link>
    </div>
  );
}
