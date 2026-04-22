import { format, subDays } from "date-fns";
import { MessageSquareHeart, TrendingUp, Smile, Frown } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";

function npsScoreFromCounts(promoters: number, passives: number, detractors: number) {
  const total = promoters + passives + detractors;
  if (total === 0) return null;
  return Math.round(((promoters - detractors) / total) * 100);
}

export default async function OpsFeedbackPage() {
  const since90 = subDays(new Date(), 90);

  const [all, byUni, recent, recentBugs] = await Promise.all([
    db.npsResponse.findMany({
      where: { createdAt: { gte: since90 } },
      select: { score: true, universityId: true },
    }),
    db.npsResponse.groupBy({
      by: ["universityId"],
      where: { createdAt: { gte: since90 } },
      _count: { id: true },
    }),
    db.npsResponse.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        user: { select: { name: true, email: true, role: true } },
      },
    }),
    db.bugReport.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { reporter: { select: { email: true } } },
    }),
  ]);

  let promoters = 0;
  let passives = 0;
  let detractors = 0;
  for (const r of all) {
    if (r.score >= 9) promoters++;
    else if (r.score >= 7) passives++;
    else detractors++;
  }
  const nps = npsScoreFromCounts(promoters, passives, detractors);

  // Per-university NPS — count + load names.
  const uniIds = byUni
    .map((r) => r.universityId)
    .filter((x): x is string => !!x);
  const unis = await db.university.findMany({
    where: { id: { in: uniIds } },
    select: { id: true, name: true },
  });
  const uniMap = new Map(unis.map((u) => [u.id, u.name]));

  // Per-university NPS needs a second pass — pull scored rows grouped by uni.
  const perUniNps: Array<{ uni: string; name: string; total: number; nps: number | null }> = [];
  for (const g of byUni) {
    if (!g.universityId) continue;
    const scores = all
      .filter((x) => x.universityId === g.universityId)
      .map((x) => x.score);
    let p = 0, ps = 0, d = 0;
    for (const s of scores) {
      if (s >= 9) p++;
      else if (s >= 7) ps++;
      else d++;
    }
    perUniNps.push({
      uni: g.universityId,
      name: uniMap.get(g.universityId) ?? g.universityId,
      total: scores.length,
      nps: npsScoreFromCounts(p, ps, d),
    });
  }

  return (
    <>
      <PageHeader
        title="Feedback & NPS"
        description="Cross-tenant satisfaction signal. Seed data via POST /api/ops/nps/seed until the in-product prompt ships."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 mb-6">
        <StatCard
          label="NPS · 90d"
          value={nps == null ? "—" : nps}
          icon={MessageSquareHeart}
          trend={{ value: `${all.length} responses`, positive: all.length > 0 }}
        />
        <StatCard label="Promoters" value={promoters} icon={Smile} />
        <StatCard
          label="Passives"
          value={passives}
          icon={TrendingUp}
        />
        <StatCard label="Detractors" value={detractors} icon={Frown} />
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="font-medium">Per-university NPS · 90d</CardTitle>
        </CardHeader>
        <CardContent>
          {perUniNps.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No university-scoped responses yet.
            </p>
          ) : (
            <ul className="divide-y">
              {perUniNps.map((u) => (
                <li key={u.uni} className="flex items-center gap-3 py-2">
                  <span className="flex-1 text-sm font-medium">{u.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                    {u.total} responses
                  </span>
                  <Badge
                    variant={
                      u.nps == null
                        ? "outline"
                        : u.nps >= 50
                        ? "default"
                        : u.nps >= 0
                        ? "secondary"
                        : "destructive"
                    }
                    className="text-xs shrink-0"
                  >
                    NPS {u.nps ?? "—"}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="font-medium">Recent responses</CardTitle>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No responses yet.
            </p>
          ) : (
            <ul className="divide-y">
              {recent.map((r) => (
                <li key={r.id} className="flex items-start gap-3 py-2.5">
                  <div
                    className={`h-9 w-9 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 tabular-nums ${
                      r.score >= 9
                        ? "bg-success/10 text-success"
                        : r.score >= 7
                        ? "bg-muted text-foreground"
                        : "bg-destructive/10 text-destructive"
                    }`}
                  >
                    {r.score}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {r.user?.name ?? "Unknown"} · {r.user?.role ?? ""}
                    </p>
                    {r.reasonText && (
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-3">
                        “{r.reasonText}”
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-0.5 shrink-0">
                    <Badge variant="outline" className="text-xs font-mono">
                      {r.source}
                    </Badge>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {format(r.createdAt, "MMM d")}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Recent bug reports</CardTitle>
        </CardHeader>
        <CardContent>
          {recentBugs.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">None.</p>
          ) : (
            <ul className="divide-y">
              {recentBugs.map((b) => (
                <li key={b.id} className="flex items-center gap-3 py-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{b.title}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {b.reporter?.email ?? "anonymous"} · {format(b.createdAt, "MMM d")}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-xs shrink-0">
                    {b.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
