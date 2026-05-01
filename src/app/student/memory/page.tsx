import Link from "next/link";
import { redirect } from "next/navigation";
import { Brain, Download } from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { EmptyState } from "@/components/layout/empty-state";
import { Button } from "@/components/ui/button";
import { MemoryListClient } from "@/components/features/memory/MemoryListClient";
import { ForgetEverythingDialog } from "@/components/features/memory/ForgetEverythingDialog";

export const dynamic = "force-dynamic";

/**
 * UX Wave 2 — Memory page promoted to a top-level student surface.
 *
 * Loads every active AgentMemory across courses (course-scoped + global
 * memories) and hands them to the client list for filter/search +
 * inline edit + provenance + export + forget-everything.
 *
 * The legacy per-course memory page at
 * /student/courses/<id>/mastery-path/memory still works (drives course-
 * scoped memory writes from the mastery path's right rail), but the
 * sidebar now points at this top-level surface.
 */
export default async function StudentMemoryPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const rows = await db.agentMemory.findMany({
    where: { studentId: session.user.id, deletedAt: null },
    orderBy: [{ updatedAt: "desc" }],
    take: 200,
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
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Memory
          </p>
          <h1 className="page-title">What Atlas knows about you</h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Every fact Atlas has written about your preferences, goals,
            misconceptions, and behaviors lives here. Edit anything wrong —
            click "Why is this here?" to see which events triggered the
            memory and which decisions consulted it.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm" className="rounded-pill text-[12px] gap-1.5">
            <Link href="/api/student/memory/export" prefetch={false}>
              <Download className="h-3 w-3" />
              Export memory
            </Link>
          </Button>
          <ForgetEverythingDialog />
        </div>
      </header>

      {rows.length === 0 ? (
        <EmptyState
          mascot="thinking"
          title="Atlas hasn't written any memories yet"
          description="As you work through sessions and the tutor learns how you study, your preferences, goals, and misconceptions will appear here."
          bordered
        />
      ) : (
        <MemoryListClient
          initialEntries={rows.map((r) => ({
            id: r.id,
            type: r.type,
            content: r.content,
            source: r.source,
            confidence: r.confidence,
            courseId: r.courseId,
            updatedAt: r.updatedAt.toISOString(),
          }))}
        />
      )}

      <p className="text-[11px] text-ink-subtle leading-relaxed flex items-start gap-2 pt-4 border-t border-border">
        <Brain className="h-3 w-3 mt-0.5 shrink-0" />
        Atlas never sells or shares this data. You own your memory — export
        it, edit it, or forget it whenever you want. Forgetting is permanent
        and immediately invalidates Atlas's planner caches.
      </p>
    </div>
  );
}
