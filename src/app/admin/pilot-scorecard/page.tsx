import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { computePilotScorecard, type MetricRow, type MetricStatus } from "@/lib/services/pilot-scorecard";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/layout/empty-state";
import { Progress } from "@/components/ui/progress";
import {
  Target,
  CheckCircle2,
  AlertTriangle,
  CircleX,
  Clock,
  HelpCircle,
  ArrowRight,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ───────────────────────────────────────────────────────────────────────────
//  Pilot Scorecard
//
//  Admin-only page that auto-computes the metrics defining MasterAlp pilot
//  success. See docs/pilot-scorecard.md for definitions and rationale.
//
//  Usage: /admin/pilot-scorecard?courseId=...
//  Without courseId: shows a course picker. Designed for the Fall 2026
//  CS 47 pilot but works for any course.
// ───────────────────────────────────────────────────────────────────────────

export default async function PilotScorecardPage({
  searchParams,
}: {
  searchParams: Promise<{ courseId?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await searchParams;

  // Picker mode — no courseId selected.
  if (!courseId) {
    const courses = await db.course.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        code: true,
        term: true,
        _count: { select: { enrollments: true } },
      },
    });

    return (
      <div>
        <PageHeader
          title="Pilot scorecard"
          description="Auto-computed metrics defining pilot success. Pick a course to see its scorecard."
        />
        {courses.length === 0 ? (
          <EmptyState
            icon={Target}
            title="No courses yet"
            description="Create a course to start measuring pilot health."
          />
        ) : (
          <div className="space-y-2 max-w-2xl">
            {courses.map((c) => (
              <Link
                key={c.id}
                href={`/admin/pilot-scorecard?courseId=${c.id}`}
                className="block"
              >
                <Card className="transition-colors hover:bg-muted/30">
                  <CardContent className="flex items-center justify-between py-3.5">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        {c.code} · {c.title}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {c.term} · {c._count.enrollments} student
                        {c._count.enrollments === 1 ? "" : "s"}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Single-course mode.
  const courseExists = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true },
  });
  if (!courseExists) notFound();

  const scorecard = await computePilotScorecard(courseId);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/pilot-scorecard"
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          ← All courses
        </Link>
        <PageHeader
          className="mt-2 mb-0"
          title={`${scorecard.course.code} pilot scorecard`}
          description={`${scorecard.course.title} · Generated ${new Date(scorecard.generatedAt).toLocaleString()}`}
        />
      </div>

      {/* Summary chips */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <SummaryChip icon={CheckCircle2} label="On track" count={scorecard.summary.onTrack} tone="success" />
        <SummaryChip icon={AlertTriangle} label="At risk" count={scorecard.summary.atRisk} tone="warning" />
        <SummaryChip icon={CircleX} label="Off track" count={scorecard.summary.offTrack} tone="destructive" />
        <SummaryChip icon={Clock} label="Pending" count={scorecard.summary.pending} tone="muted" />
        <SummaryChip icon={HelpCircle} label="No data" count={scorecard.summary.noData} tone="muted" />
      </div>

      <div className="space-y-3">
        {scorecard.metrics.map((m) => (
          <MetricCard key={m.id} metric={m} />
        ))}
      </div>

      <p className="text-xs text-muted-foreground pt-4 border-t border-border/60">
        See <Link href="/docs/pilot-scorecard" className="underline hover:text-foreground">docs/pilot-scorecard.md</Link> for metric definitions, target rationale, and the baseline-gathering plan.
      </p>
    </div>
  );
}

function SummaryChip({
  icon: Icon,
  label,
  count,
  tone,
}: {
  icon: typeof CheckCircle2;
  label: string;
  count: number;
  tone: "success" | "warning" | "destructive" | "muted";
}) {
  const toneClass =
    tone === "success"
      ? "text-success"
      : tone === "warning"
        ? "text-warning"
        : tone === "destructive"
          ? "text-destructive"
          : "text-muted-foreground";
  return (
    <Card>
      <CardContent className="flex items-center gap-3 py-3">
        <Icon className={cn("h-4 w-4 shrink-0", toneClass)} />
        <div className="min-w-0">
          <p className="text-lg font-semibold tabular-nums leading-none">
            {count}
          </p>
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground mt-1">
            {label}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function MetricCard({ metric: m }: { metric: MetricRow }) {
  const formattedValue = formatValue(m.value, m.unit);
  const formattedTarget = m.target != null ? formatValue(m.target, m.unit) : null;
  const formattedBaseline = m.baseline != null ? formatValue(m.baseline, m.unit) : null;
  const progressShare = computeProgressShare(m);

  return (
    <Card className={cn("border-l-4", borderToneClass(m.status))}>
      <CardContent className="py-4 space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">{m.label}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {m.description}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className={cn("text-2xl font-semibold tabular-nums leading-none", textToneClass(m.status))}>
              {formattedValue}
            </p>
            <p className="text-[11px] text-muted-foreground mt-1">
              <StatusBadge status={m.status} />
            </p>
          </div>
        </div>
        {progressShare != null && (
          <Progress value={progressShare} className="h-1.5" />
        )}
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          {formattedTarget && (
            <span>
              Target: <span className="text-foreground font-medium">{formattedTarget}</span>
            </span>
          )}
          {formattedBaseline ? (
            <span>
              Baseline: <span className="text-foreground font-medium">{formattedBaseline}</span>
              {m.baselineLabel && <span className="text-muted-foreground/70"> ({m.baselineLabel})</span>}
            </span>
          ) : (
            <span className="text-muted-foreground/70">Baseline: pending Prof. Paravastu</span>
          )}
        </div>
        {m.note && (
          <p className="text-xs italic text-muted-foreground pt-1">{m.note}</p>
        )}
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status }: { status: MetricStatus }) {
  const label = {
    "on-track": "On track",
    "at-risk": "At risk",
    "off-track": "Off track",
    pending: "Pending",
    "no-data": "No data yet",
  }[status];
  return <span className={textToneClass(status)}>{label}</span>;
}

function formatValue(value: number | null, unit: string) {
  if (value == null) return "—";
  // Most metrics are 0..100 percentages — round to integer. Mastery gain
  // (" pts") shows one decimal so a 14.3-pt gain reads accurately.
  if (unit === " pts") return `${value.toFixed(1)}${unit}`;
  return `${Math.round(value)}${unit}`;
}

function computeProgressShare(m: MetricRow): number | null {
  if (m.value == null || m.target == null) return null;
  if (!m.higherIsBetter) {
    // Lower-is-better: invert so the bar still fills "toward target".
    if (m.value <= 0) return 100;
    return Math.max(0, Math.min(100, (m.target / m.value) * 100));
  }
  return Math.max(0, Math.min(100, (m.value / m.target) * 100));
}

function borderToneClass(status: MetricStatus): string {
  return {
    "on-track": "border-l-success",
    "at-risk": "border-l-warning",
    "off-track": "border-l-destructive",
    pending: "border-l-muted",
    "no-data": "border-l-muted",
  }[status];
}

function textToneClass(status: MetricStatus): string {
  return {
    "on-track": "text-success",
    "at-risk": "text-warning",
    "off-track": "text-destructive",
    pending: "text-muted-foreground",
    "no-data": "text-muted-foreground",
  }[status];
}
