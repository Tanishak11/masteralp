/**
 * UX Wave 3 — Skills constellation upgraded with the new
 * ConstellationCanvas (proper 2D canvas; 3D upgrade lands in W7) +
 * DomainLegend, anchored by the warm-page header.
 */

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { ConstellationCanvas, type Star } from "@/components/features/skills/ConstellationCanvas";
import { DomainLegend } from "@/components/features/skills/DomainLegend";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { EmptyState } from "@/components/layout/empty-state";
import { Use3D } from "@/components/3d/Use3D";
import { ConstellationScene } from "@/components/3d/ConstellationScene";

export const dynamic = "force-dynamic";

export default async function StudentSkillsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const states = await db.universalKnowledgeState.findMany({
    where: { studentId: session.user.id },
    orderBy: [{ pKnown: "desc" }, { recencyDays: "asc" }],
    select: {
      pKnown: true,
      recencyDays: true,
      evidence: true,
      universalConcept: {
        select: { id: true, name: true, slug: true },
      },
    },
  });

  // Resolve concept names so the side panel can show readable evidence
  // (per-course conceptId → human name) without an extra client fetch.
  const evidenceConceptIds = new Set<string>();
  for (const s of states) {
    const ev = (s.evidence as Array<{ conceptId?: string }> | null) ?? [];
    for (const e of ev) {
      if (e.conceptId) evidenceConceptIds.add(e.conceptId);
    }
  }
  const concepts =
    evidenceConceptIds.size > 0
      ? await db.concept.findMany({
          where: { id: { in: Array.from(evidenceConceptIds) } },
          select: {
            id: true,
            name: true,
            course: { select: { code: true, title: true } },
          },
        })
      : [];
  const conceptMeta = new Map(
    concepts.map((c) => [
      c.id,
      { name: c.name, courseCode: c.course.code, courseTitle: c.course.title },
    ]),
  );

  // Map slug to a coarse domain. Slugs typically follow `domain/concept`
  // convention; if not, fall back to "general".
  const stars: Star[] = states.map((s) => {
    const slug = s.universalConcept.slug ?? "";
    const domain = slug.includes("/") ? slug.split("/")[0] : "general";
    return {
      id: s.universalConcept.id,
      name: s.universalConcept.name,
      pKnown: s.pKnown,
      recencyDays: s.recencyDays,
      domain,
      evidence: ((s.evidence as Array<{
        conceptId: string;
        courseId: string;
        pKnown: number;
        weight: number;
      }> | null) ?? []).map((e) => {
        const meta = conceptMeta.get(e.conceptId);
        return {
          conceptId: e.conceptId,
          conceptName: meta?.name ?? "Untitled concept",
          courseCode: meta?.courseCode ?? null,
          courseTitle: meta?.courseTitle ?? null,
          pKnown: e.pKnown,
          weight: e.weight,
        };
      }),
    };
  });

  const domains = Array.from(new Set(stars.map((s) => s.domain ?? "general"))).slice(0, 12);

  return (
    <div className="space-y-6">
      <header className="rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex items-start gap-4">
        <AtlasMascot pose="summit-flag" size={64} accessory="graduation-cap" animate />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Skills constellation
          </p>
          <h1 className="page-title">Every concept you've touched, rolled up</h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Bigger, brighter stars are concepts you've mastered most
            recently. Click any star to drill into the per-course evidence
            that contributes to its mastery score.
          </p>
        </div>
      </header>

      {stars.length === 0 ? (
        <EmptyState
          mascot="climbing"
          title="No constellation yet"
          description="Your skills appear here as you cover material. Finish your first session in any course to see your first star."
          bordered
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_280px]" data-coach-mark="skills-constellation">
          <Use3D
            scene={<ConstellationScene stars={stars} />}
            fallback={<ConstellationCanvas stars={stars} seed={session.user.id} />}
          />
          <DomainLegend domains={domains} />
        </div>
      )}
    </div>
  );
}
