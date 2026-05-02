import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Notebook — STUB (P1).
 *
 * The durable Atlas-co-authored Notebook (Pillar 3) lands in P19 once
 * the session Analysis Card (P10) has produced enough content to distill.
 * Each session, lecture, and Atlas chat distills into one or more
 * Notebook lines that the student can edit, reorganize, or export.
 */
export default async function NotebookPage({ params }: Props) {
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
        Notebook
      </p>
      <h1 className="text-[var(--type-hero,32px)] font-medium tracking-tight">
        Your notebook is coming.
      </h1>
      <p className="max-w-md text-balance text-muted-foreground">
        Sessions, lectures, and chats will distill into a notebook you keep —
        Atlas writes the draft, you edit and own it.
      </p>
    </div>
  );
}
