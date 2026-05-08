import Link from "next/link";
import { redirect } from "next/navigation";
import { Pencil, ArrowRight, Wand2, Store, GitBranch } from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { EmptyState } from "@/components/layout/empty-state";
import { GenerateQuestionsPanel } from "@/components/features/professor/authoring/GenerateQuestionsPanel";
import { ConceptGraphEditor } from "@/components/features/professor/authoring/ConceptGraphEditor";
import { MarketplacePublishWizard } from "@/components/features/professor/authoring/MarketplacePublishWizard";

export const dynamic = "force-dynamic";

/**
 * UX Wave 4 — top-level Authoring surface.
 *
 * Course picker on the left rail; the picked course's authoring
 * panels (Generate questions / Concept graph editor / Marketplace
 * publish) render on the right. URL-shareable via `?course=…`.
 */

type Props = { searchParams: Promise<{ course?: string }> };

export default async function AuthoringPage({ searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const courses = await db.course.findMany({
    where: { professorId: session.user.id },
    orderBy: { updatedAt: "desc" },
    select: { id: true, code: true, title: true, term: true },
  });

  const sp = await searchParams;
  const activeId = sp.course ?? courses[0]?.id ?? null;
  const active = courses.find((c) => c.id === activeId) ?? null;

  let panels: React.ReactNode = null;
  if (active) {
    const [concepts, edgeCount, listing] = await Promise.all([
      db.concept.findMany({
        where: { courseId: active.id },
        select: { id: true, name: true },
        orderBy: { sortOrder: "asc" },
      }),
      conceptPrerequisiteCountForCourse(active.id),
      safeListing(active.id),
    ]);

    panels = (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="lg:col-span-2">
          <GenerateQuestionsPanel courseId={active.id} concepts={concepts} />
        </div>
        <ConceptGraphEditor
          courseId={active.id}
          conceptCount={concepts.length}
          edgeCount={edgeCount}
        />
        <MarketplacePublishWizard courseId={active.id} existingListing={listing} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex items-start gap-4">
        <AtlasMascot pose="focused" size={64} accessory="pointer" animate />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Authoring
          </p>
          <h1 className="page-title">Atlas writes with you</h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Examiner-driven question generation, drag-drop concept graph
            editing, and one-wizard marketplace publishing.
          </p>
        </div>
      </header>

      {courses.length === 0 ? (
        <EmptyState
          mascot="lost"
          title="No courses yet"
          description="Create a course first — Atlas authoring needs a course context."
          bordered
          action={{ label: "Create a course", href: "/professor/courses" }}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
          <aside aria-label="Course picker">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted mb-2 px-3">
              Course
            </p>
            <ul className="space-y-1">
              {courses.map((c) => {
                const isActive = c.id === active?.id;
                return (
                  <li key={c.id}>
                    <Link
                      href={`/professor/authoring?course=${c.id}`}
                      className={
                        isActive
                          ? "flex items-center gap-2 rounded-tile border border-progress/30 bg-progress-soft px-3 py-2.5 text-sm font-bold text-progress-deep shadow-depth-1"
                          : "flex items-center gap-2 rounded-tile border border-transparent bg-card px-3 py-2.5 text-sm text-ink-muted hover:bg-muted/40 hover:text-foreground"
                      }
                    >
                      <Pencil className="h-3.5 w-3.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                          {c.code} · {c.term}
                        </p>
                        <p className="text-sm font-semibold text-ink-strong truncate">{c.title}</p>
                      </div>
                      <ArrowRight className="h-3 w-3 shrink-0 text-ink-subtle" />
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 rounded-card bg-thinking-soft border border-thinking/20 p-3 space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-widest text-thinking flex items-center gap-1.5">
                <Wand2 className="h-3 w-3" /> Quick actions
              </p>
              <ul className="space-y-1.5 text-xs text-ink">
                <li className="flex items-center gap-1.5">
                  <Wand2 className="h-3 w-3 text-thinking" />
                  Generate questions in seconds
                </li>
                <li className="flex items-center gap-1.5">
                  <GitBranch className="h-3 w-3 text-momentum-deep" />
                  Edit prerequisites by drag-drop
                </li>
                <li className="flex items-center gap-1.5">
                  <Store className="h-3 w-3 text-summit" />
                  Publish to the marketplace
                </li>
              </ul>
            </div>
          </aside>
          <section>{panels}</section>
        </div>
      )}
    </div>
  );
}

async function conceptPrerequisiteCountForCourse(courseId: string): Promise<number> {
  // Edges where the dependent concept lives in this course.
  const concepts = await db.concept.findMany({
    where: { courseId },
    select: { id: true },
  });
  if (concepts.length === 0) return 0;
  return db.conceptPrerequisite.count({
    where: { dependentId: { in: concepts.map((c) => c.id) } },
  });
}

async function safeListing(courseId: string): Promise<{ id: string; kind: string; adoptionCount: number } | null> {
  try {
    const dbAny = db as unknown as {
      marketplaceListing?: {
        findFirst: (args: unknown) => Promise<{ id: string; kind: string; adoptionCount: number } | null>;
      };
    };
    if (!dbAny.marketplaceListing) return null;
    const row = await dbAny.marketplaceListing.findFirst({
      where: { sourceCourseId: courseId },
      orderBy: { createdAt: "desc" },
      select: { id: true, kind: true, adoptionCount: true },
    });
    return row;
  } catch {
    return null;
  }
}
