/**
 * UX Wave 5 — Marketplace browse, polished.
 *
 * Same data wiring as Phase 17, redesigned chrome:
 *   - Warm header with mascot + usage hint
 *   - Filter chips inline at top
 *   - Card hover preview with adoption count chip + tag list
 *   - Empty state with mascot
 */

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Store, ArrowRight, Library, GitBranch, Users2 } from "lucide-react";
import { format } from "date-fns";
import type { MarketplaceListingView } from "@/lib/types/marketplace";
import { MarketplaceFilters } from "@/components/features/marketplace/MarketplaceFilters";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/layout/empty-state";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; q?: string; tag?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const sp = await searchParams;
  const kind = sp.kind === "QUESTION_BANK" || sp.kind === "CONCEPT_GRAPH" ? sp.kind : undefined;
  const q = (sp.q ?? "").trim();
  const tag = sp.tag;

  const listings = await db.marketplaceListing.findMany({
    where: {
      isActive: true,
      ...(kind ? { kind } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { description: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(tag ? { tags: { has: tag } } : {}),
    },
    orderBy: { publishedAt: "desc" },
    take: 24,
    select: {
      id: true,
      kind: true,
      title: true,
      description: true,
      tags: true,
      publishedAt: true,
      payload: true,
      publisher: {
        select: { name: true, university: { select: { name: true } } },
      },
      _count: { select: { adoptions: true } },
    },
  });

  const views: MarketplaceListingView[] = listings.map((l) => {
    const payload = l.payload as {
      sourceCourseCode?: string;
      sourceCourseTitle?: string;
      questions?: unknown[];
      concepts?: unknown[];
      prerequisites?: unknown[];
    };
    return {
      id: l.id,
      kind: l.kind,
      title: l.title,
      description: l.description,
      tags: l.tags,
      publishedAt: l.publishedAt.toISOString(),
      publisherName: l.publisher.name,
      publisherUniversity: l.publisher.university?.name ?? null,
      sourceCourseCode: payload.sourceCourseCode ?? "?",
      sourceCourseTitle: payload.sourceCourseTitle ?? "?",
      adoptionCount: l._count.adoptions,
      stats: {
        questionCount: Array.isArray(payload.questions) ? payload.questions.length : undefined,
        conceptCount: Array.isArray(payload.concepts) ? payload.concepts.length : undefined,
        prerequisiteCount: Array.isArray(payload.prerequisites) ? payload.prerequisites.length : undefined,
      },
    };
  });

  return (
    <div className="max-w-6xl mx-auto py-10 px-4 space-y-6">
      <header className="rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex items-start gap-5">
        <AtlasMascot pose="encouraging" size={72} accessory="pointer" animate />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Atlas marketplace
          </p>
          <h1 className="page-title text-3xl">
            Question banks &amp; concept graphs from peers across institutions
          </h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Adopt a listing to clone its content into one of your courses
            — concepts auto-remap to your course's existing taxonomy by
            name. Original publisher stays attributed; their students
            never see your name unless you opt in.
          </p>
        </div>
      </header>

      <MarketplaceFilters initialKind={kind} initialQ={q} initialTag={tag} />

      {views.length === 0 ? (
        <EmptyState
          mascot={q || tag || kind ? "lost" : "climbing"}
          title={q || tag || kind ? "Nothing matches" : "No listings yet"}
          description={
            q || tag || kind
              ? "Try clearing your filters."
              : "Be the first — publish a course's question bank or concept graph from your professor authoring surface."
          }
          bordered
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {views.map((v) => (
            <Link
              key={v.id}
              href={`/marketplace/${v.id}`}
              className={cn(
                "group flex flex-col gap-3 rounded-card border border-border bg-card p-5",
                "shadow-depth-1 hover:shadow-depth-2 transition-shadow ease-snap",
              )}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <Badge
                  variant="outline"
                  className={cn(
                    "rounded-pill text-[10px] font-bold uppercase tracking-widest",
                    v.kind === "QUESTION_BANK"
                      ? "border-thinking/30 bg-thinking-soft text-thinking"
                      : "border-momentum/30 bg-momentum-soft text-momentum-deep",
                  )}
                >
                  {v.kind === "QUESTION_BANK" ? (
                    <Library className="h-3 w-3 mr-1" />
                  ) : (
                    <GitBranch className="h-3 w-3 mr-1" />
                  )}
                  {v.kind === "QUESTION_BANK" ? "Question bank" : "Concept graph"}
                </Badge>
                <Badge
                  variant="outline"
                  className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-border bg-card text-ink-muted"
                >
                  <Users2 className="h-3 w-3 mr-1" />
                  {v.adoptionCount} adoption{v.adoptionCount === 1 ? "" : "s"}
                </Badge>
              </div>

              <div>
                <h3 className="text-base font-bold tracking-tight text-ink-strong">
                  {v.title}
                </h3>
                {v.description && (
                  <p className="mt-1 text-xs text-ink-muted line-clamp-3 leading-snug">
                    {v.description}
                  </p>
                )}
              </div>

              <div className="text-[11px] text-ink-muted space-y-0.5">
                <div>
                  <span className="font-semibold text-ink">{v.publisherName}</span>
                  {v.publisherUniversity ? ` · ${v.publisherUniversity}` : ""}
                </div>
                <div className="font-mono">
                  {v.sourceCourseCode} · {v.sourceCourseTitle}
                </div>
                <div className="font-mono">
                  Published {format(new Date(v.publishedAt), "MMM d, yyyy")}
                </div>
              </div>

              {v.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {v.tags.slice(0, 5).map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center text-[10px] font-mono text-ink-subtle bg-secondary rounded-pill px-2 py-0.5"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-auto flex items-center justify-between pt-2 border-t border-border text-[11px] font-bold text-ink-muted">
                <span className="inline-flex items-center gap-3 font-mono">
                  {v.stats.questionCount !== undefined && (
                    <span>
                      <span className="text-ink-strong">{v.stats.questionCount}</span> Q
                    </span>
                  )}
                  {v.stats.conceptCount !== undefined && (
                    <span>
                      <span className="text-ink-strong">{v.stats.conceptCount}</span> concepts
                    </span>
                  )}
                  {v.stats.prerequisiteCount !== undefined && (
                    <span>
                      <span className="text-ink-strong">{v.stats.prerequisiteCount}</span> edges
                    </span>
                  )}
                </span>
                <span className="inline-flex items-center gap-1 text-thinking group-hover:translate-x-0.5 transition-transform">
                  Adopt <ArrowRight className="h-3 w-3" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}

      <p className="rounded-card border border-border bg-card p-4 text-[11px] text-ink-subtle leading-relaxed flex items-start gap-2">
        <Store className="h-3 w-3 mt-0.5 shrink-0 text-summit" />
        Adopting a listing copies the questions / concepts / prerequisites
        into your selected course as drafts. You review + edit before
        publishing into an assessment.
      </p>
    </div>
  );
}
