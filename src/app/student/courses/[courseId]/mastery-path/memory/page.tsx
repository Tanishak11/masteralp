import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { MemoryPanel } from "@/components/features/mastery-path/memory/MemoryPanel";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

export default async function MemoryPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrollment) notFound();

  const rows = await db.agentMemory.findMany({
    where: {
      studentId: session.user.id,
      deletedAt: null,
      OR: [{ courseId: enrollment.courseId }, { courseId: null }],
    },
    orderBy: [{ updatedAt: "desc" }],
    take: 100,
    select: {
      id: true,
      type: true,
      content: true,
      source: true,
      confidence: true,
      courseId: true,
      updatedAt: true,
    },
  });

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <h1 className="text-xl font-semibold">What Atlas knows about you</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          These are the facts Atlas remembers across sessions. Edit anything wrong, or delete
          what you&apos;d rather it forget.
        </p>
      </div>
      <MemoryPanel
        courseId={enrollment.courseId}
        initialEntries={rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() }))}
      />
    </div>
  );
}
