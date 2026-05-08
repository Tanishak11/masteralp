import { format, formatDistanceToNow } from "date-fns";
import { Activity, GitMerge, Store, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Phase 17 — /ops/marketplace.
 *
 * Health surface: total listings (by kind), total adoptions (24h / 7d),
 * top-adopted listings, recent adoption activity.
 */
export default async function OpsMarketplacePage() {
  const [
    listingsByKind,
    activeListings,
    totalAdoptions,
    adoptions24h,
    adoptions7d,
    topAdopted,
    recentAdoptions,
  ] = await Promise.all([
    db.marketplaceListing.groupBy({
      by: ["kind"],
      _count: { _all: true },
      where: { isActive: true },
    }),
    db.marketplaceListing.count({ where: { isActive: true } }),
    db.marketplaceAdoption.count(),
    db.marketplaceAdoption.count({
      where: { adoptedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    }),
    db.marketplaceAdoption.count({
      where: { adoptedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
    }),
    db.marketplaceListing.findMany({
      where: { isActive: true },
      orderBy: { adoptions: { _count: "desc" } },
      take: 10,
      select: {
        id: true,
        title: true,
        kind: true,
        publishedAt: true,
        publisher: { select: { name: true } },
        _count: { select: { adoptions: true } },
      },
    }),
    db.marketplaceAdoption.findMany({
      orderBy: { adoptedAt: "desc" },
      take: 30,
      select: {
        id: true,
        adoptedAt: true,
        cloneMetadata: true,
        listing: {
          select: { id: true, title: true, kind: true },
        },
        adopter: { select: { name: true } },
        adoptingCourse: { select: { code: true, title: true } },
      },
    }),
  ]);

  const kindCounts = new Map(listingsByKind.map((r) => [r.kind, r._count._all]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketplace"
        description="Phase 17 — listings + adoptions across institutions."
      />

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <StatCard
          label="Active listings"
          value={activeListings.toString()}
          icon={Store}
        />
        <StatCard
          label="Adoptions (24h)"
          value={adoptions24h.toString()}
          icon={Activity}
        />
        <StatCard
          label="Adoptions (7d)"
          value={adoptions7d.toString()}
          icon={TrendingUp}
        />
        <StatCard
          label="Total adoptions"
          value={totalAdoptions.toString()}
          icon={GitMerge}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Listings by kind</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <Badge variant="outline">
              QUESTION_BANK: {kindCounts.get("QUESTION_BANK") ?? 0}
            </Badge>
            <Badge variant="outline">
              CONCEPT_GRAPH: {kindCounts.get("CONCEPT_GRAPH") ?? 0}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Top adopted listings (top 10)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {topAdopted.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No listings yet. Professors haven&rsquo;t published any
              question banks or concept graphs to the marketplace.
            </p>
          ) : (
            topAdopted.map((l) => (
              <div
                key={l.id}
                className="flex items-center gap-3 text-xs px-2 py-1 rounded hover:bg-muted/50"
              >
                <Badge variant="outline" className="text-[10px]">
                  {l.kind === "QUESTION_BANK" ? "QB" : "CG"}
                </Badge>
                <span className="font-medium truncate flex-1 min-w-0">
                  {l.title}
                </span>
                <span className="text-muted-foreground tabular-nums w-32 truncate">
                  by {l.publisher.name}
                </span>
                <span className="text-muted-foreground tabular-nums w-20 text-right">
                  {l._count.adoptions} adopt
                  {l._count.adoptions === 1 ? "" : "s"}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Recent adoptions (last 30)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {recentAdoptions.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No adoptions yet.
            </p>
          ) : (
            recentAdoptions.map((a) => {
              const meta = a.cloneMetadata as {
                questionsCopied?: number;
                conceptsRemapped?: number;
                conceptsCreated?: number;
              } | null;
              return (
                <div
                  key={a.id}
                  className="flex items-center gap-3 text-xs px-2 py-1 rounded hover:bg-muted/50"
                >
                  <span
                    className="text-muted-foreground tabular-nums w-20"
                    title={format(a.adoptedAt, "PPpp")}
                  >
                    {formatDistanceToNow(a.adoptedAt, { addSuffix: false })}
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    {a.listing.kind === "QUESTION_BANK" ? "QB" : "CG"}
                  </Badge>
                  <span className="font-medium truncate w-48 min-w-0">
                    {a.listing.title}
                  </span>
                  <span className="text-muted-foreground truncate flex-1 min-w-0">
                    → {a.adoptingCourse.code} {a.adoptingCourse.title}
                  </span>
                  <span className="text-muted-foreground tabular-nums w-16 text-right">
                    {meta?.questionsCopied ?? 0} q
                  </span>
                  <span className="text-muted-foreground tabular-nums w-16 text-right">
                    +{meta?.conceptsCreated ?? 0} c
                  </span>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
