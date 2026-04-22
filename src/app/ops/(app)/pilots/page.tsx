import Link from "next/link";
import { Target } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { computePilotScorecard } from "@/lib/services/pilot-scorecard";

const STATUS_VARIANT: Record<
  string,
  "default" | "secondary" | "outline" | "destructive"
> = {
  "on-track": "default",
  "at-risk": "secondary",
  "off-track": "destructive",
  pending: "outline",
  "no-data": "outline",
};

export default async function OpsPilotsPage() {
  const pilotCourses = await db.course.findMany({
    where: { pilotLabel: { not: null } },
    select: {
      id: true,
      title: true,
      code: true,
      pilotLabel: true,
      university: { select: { name: true, slug: true } },
      _count: { select: { enrollments: true, assessments: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  const scorecards = await Promise.all(
    pilotCourses.map(async (c) => {
      try {
        const sc = await computePilotScorecard(c.id);
        return { course: c, scorecard: sc, error: null as string | null };
      } catch (err) {
        return {
          course: c,
          scorecard: null,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    })
  );

  return (
    <>
      <PageHeader
        title="Pilots"
        description="Courses flagged with a pilotLabel. Each row rolls up the 8 pilot metrics."
      />

      {pilotCourses.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <Target className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">
              No courses flagged as pilots yet.
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Set <code className="bg-muted px-1 py-0.5 rounded text-xs">courses.pilotLabel</code> via SQL to include a course here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {scorecards.map(({ course, scorecard, error }) => (
            <Card key={course.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="min-w-0">
                  <CardTitle className="font-medium">
                    {course.code}: {course.title}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {course.university?.name ?? "—"} · {course.pilotLabel}
                  </p>
                </div>
                <Link
                  href={`/admin/pilot-scorecard?courseId=${course.id}`}
                  className="text-xs text-muted-foreground hover:text-foreground shrink-0"
                >
                  Full scorecard →
                </Link>
              </CardHeader>
              <CardContent>
                {error ? (
                  <p className="text-sm text-destructive">Error: {error}</p>
                ) : scorecard ? (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                    {scorecard.metrics.map((m) => (
                      <div key={m.id} className="rounded-lg border p-2">
                        <p className="text-[11px] text-muted-foreground uppercase tracking-wide truncate">
                          {m.label}
                        </p>
                        <div className="flex items-baseline justify-between gap-2 mt-0.5">
                          <p className="text-sm font-semibold tabular-nums">
                            {m.value != null ? `${m.value}${m.unit ?? ""}` : "—"}
                          </p>
                          <Badge
                            variant={STATUS_VARIANT[m.status] ?? "outline"}
                            className="text-[10px]"
                          >
                            {m.status}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No metrics yet.</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
