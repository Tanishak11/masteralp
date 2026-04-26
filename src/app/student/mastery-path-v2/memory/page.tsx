import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { MemoryPanel } from "@/components/features/mastery-path-v2/memory/MemoryPanel";

export const dynamic = "force-dynamic";

export default async function MemoryPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const rows = await db.agentMemory.findMany({
    where: { studentId: session.user.id, deletedAt: null },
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
        initialEntries={rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() }))}
      />
    </div>
  );
}
