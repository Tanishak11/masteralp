/**
 * Phase 14 — Lecture Live podium screen.
 *
 * Server component: validates ownership and resolves any active session
 * for this course before handing off to the client component.
 */

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import { LectureLiveClient } from "@/components/features/professor/lecture/LectureLiveClient";

export const dynamic = "force-dynamic";

export default async function LectureLivePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true },
  });
  if (!course) notFound();
  if (
    course.professorId !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    notFound();
  }

  const active = await db.lectureSession.findFirst({
    where: { courseId, endedAt: null },
    orderBy: { startedAt: "desc" },
    select: { id: true, endedAt: true },
  });

  return (
    <LectureLiveClient
      courseId={courseId}
      initialSessionId={active?.id ?? null}
      initialEnded={!!active?.endedAt}
    />
  );
}
