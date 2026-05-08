import { format, formatDistanceToNow } from "date-fns";
import { ShieldAlert, ClipboardList, BarChart2, Flag } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Phase 18 — /ops/grading-review
 *
 * Open-response grades flagged by the Verifier (humanReviewRequired).
 * Admins skim, optionally override. The override flow itself lives in
 * the existing AttemptResponse review path (manualOverride field) — for
 * V1 we just surface what needs eyes.
 */
export default async function OpsGradingReviewPage() {
  const [pending, recent, total7d] = await Promise.all([
    db.openResponseGrade.findMany({
      where: { humanReviewRequired: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.openResponseGrade.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    db.openResponseGrade.count({
      where: {
        createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
    }),
  ]);

  const flagRate7d =
    total7d > 0
      ? (
          (await db.openResponseGrade.count({
            where: {
              humanReviewRequired: true,
              createdAt: {
                gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
              },
            },
          })) /
          total7d
        ) * 100
      : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Grading Review"
        description="Phase 18 — open-response grades the Verifier flagged for human review."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard
          label="Pending review"
          value={pending.length.toString()}
          icon={Flag}
        />
        <StatCard
          label="7-day total grades"
          value={total7d.toString()}
          icon={ClipboardList}
        />
        <StatCard
          label="7-day flag rate"
          value={`${flagRate7d.toFixed(1)}%`}
          icon={BarChart2}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <ShieldAlert className="h-4 w-4 text-amber-500" />
            Flagged grades awaiting review ({pending.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing to review. The Verifier's confidence loop has approved
              every recent grade.
            </p>
          ) : (
            pending.map((g) => (
              <FlaggedRow
                key={g.id}
                grade={{
                  id: g.id,
                  approachScore: g.approachScore,
                  correctnessScore: g.correctnessScore,
                  criticConfidence: g.criticConfidence,
                  graderModel: g.graderModel,
                  createdAt: g.createdAt,
                }}
              />
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Last 25 grades</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">No grades yet.</p>
          ) : (
            recent.map((g) => (
              <RecentRow
                key={g.id}
                grade={{
                  id: g.id,
                  approachScore: g.approachScore,
                  correctnessScore: g.correctnessScore,
                  humanReviewRequired: g.humanReviewRequired,
                  criticConfidence: g.criticConfidence,
                  verifierVerdict: g.verifierVerdict,
                  createdAt: g.createdAt,
                }}
              />
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function FlaggedRow({
  grade,
}: {
  grade: {
    id: string;
    approachScore: number;
    correctnessScore: number;
    criticConfidence: number;
    graderModel: string;
    createdAt: Date;
  };
}) {
  return (
    <div className="flex items-center gap-3 px-2 py-1.5 rounded bg-amber-50/40 dark:bg-amber-950/10 text-xs">
      <span className="font-mono text-[10px] text-muted-foreground w-20 truncate">
        {grade.id.slice(0, 8)}
      </span>
      <span className="text-muted-foreground tabular-nums w-32">
        approach {(grade.approachScore * 100).toFixed(0)}% · correct{" "}
        {(grade.correctnessScore * 100).toFixed(0)}%
      </span>
      <span className="text-muted-foreground tabular-nums">
        conf {grade.criticConfidence.toFixed(2)}
      </span>
      <span className="text-muted-foreground flex-1">{grade.graderModel}</span>
      <span
        className="text-muted-foreground shrink-0"
        title={format(grade.createdAt, "PPpp")}
      >
        {formatDistanceToNow(grade.createdAt, { addSuffix: true })}
      </span>
    </div>
  );
}

function RecentRow({
  grade,
}: {
  grade: {
    id: string;
    approachScore: number;
    correctnessScore: number;
    humanReviewRequired: boolean;
    criticConfidence: number;
    verifierVerdict: string | null;
    createdAt: Date;
  };
}) {
  return (
    <div className="flex items-center gap-3 px-2 py-1.5 rounded hover:bg-muted/50 text-xs">
      <span className="font-mono text-[10px] text-muted-foreground w-20 truncate">
        {grade.id.slice(0, 8)}
      </span>
      <span className="text-muted-foreground tabular-nums w-24">
        {(grade.approachScore * 100).toFixed(0)}% / {(grade.correctnessScore * 100).toFixed(0)}%
      </span>
      <span className="text-muted-foreground w-16">
        {grade.verifierVerdict ?? "—"}
      </span>
      {grade.humanReviewRequired && (
        <ShieldAlert className="h-3.5 w-3.5 text-amber-500 shrink-0" />
      )}
      <span className="flex-1" />
      <span
        className="text-muted-foreground shrink-0"
        title={format(grade.createdAt, "PPpp")}
      >
        {formatDistanceToNow(grade.createdAt, { addSuffix: true })}
      </span>
    </div>
  );
}
