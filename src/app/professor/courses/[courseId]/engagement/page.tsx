import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { getCourseEngagement } from "@/lib/services/analytics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Activity,
  Users,
  Clock,
  PlayCircle,
  CheckCircle2,
  XCircle,
  FileText,
  Lightbulb,
  ArrowRight,
} from "lucide-react";
import { EmptyState } from "@/components/layout/empty-state";
import { EngagementSparkline } from "@/components/features/analytics/engagement-sparkline";

// ───────────────────────────────────────────────────────────────────────────
//  Course Engagement
//
//  Pilot-critical view: lets Prof. Paravastu see at a glance whether
//  students are *using* MasterAlp, separate from how they're *performing* on
//  it (which is the Analytics tab). Gates the pilot success scorecard
//  signal "% students completing ≥1 study session/week".
// ───────────────────────────────────────────────────────────────────────────

export default async function CourseEngagementPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;
  const course = await db.course.findFirst({
    where: { id: courseId, professorId: session.user.id },
    select: { id: true, title: true },
  });
  if (!course) notFound();

  const e = await getCourseEngagement(courseId);

  if (e.enrollmentCount === 0) {
    return (
      <EmptyState
        icon={Users}
        title="No students enrolled"
        description="Add students to your course to see engagement data."
        action={{
          label: "Add students",
          href: `/professor/courses/${courseId}/students`,
        }}
      />
    );
  }

  const dauShare = e.enrollmentCount ? e.dau / e.enrollmentCount : 0;
  const wauShare = e.enrollmentCount ? e.wau / e.enrollmentCount : 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Engagement</h2>
        <p className="text-sm text-muted-foreground">
          How students are using MasterAlp — last 14 days unless noted.
        </p>
      </div>

      {/* Top-line activity */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          icon={Activity}
          label="Active today"
          value={`${e.dau}`}
          sub={`${Math.round(dauShare * 100)}% of class · 24h`}
        />
        <MetricCard
          icon={Users}
          label="Active this week"
          value={`${e.wau}`}
          sub={`${Math.round(wauShare * 100)}% of class · 7d`}
        />
        <MetricCard
          icon={PlayCircle}
          label="Sessions started"
          value={`${e.sessions.started}`}
          sub={`${e.sessions.completed} completed · ${e.sessions.abandoned} abandoned`}
        />
        <MetricCard
          icon={Clock}
          label="Avg. session"
          value={
            e.sessions.avgDurationMinutes != null
              ? `${e.sessions.avgDurationMinutes} min`
              : "—"
          }
          sub={`${Math.round(e.sessions.completionRate * 100)}% completion rate`}
        />
      </div>

      {/* Daily activity sparkline */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            Daily activity
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Distinct students with any learning event, per day.
          </p>
        </CardHeader>
        <CardContent>
          <EngagementSparkline data={e.dailyActivity} />
        </CardContent>
      </Card>

      {/* Adoption + content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
              Study plan adoption
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-semibold tabular-nums">
                {e.studyPlan.studentsWithActivePlan}
                <span className="text-base text-muted-foreground font-normal">
                  {" / "}
                  {e.enrollmentCount}
                </span>
              </span>
              <span className="text-sm text-muted-foreground">
                {Math.round(e.studyPlan.activePlanShare * 100)}% have an active plan
              </span>
            </div>
            <Progress value={e.studyPlan.activePlanShare * 100} className="h-2" />
            <div className="grid grid-cols-3 gap-2 pt-2 text-xs">
              <SessionStatBadge
                icon={CheckCircle2}
                label="Completed"
                value={e.sessions.completed}
                tone="success"
              />
              <SessionStatBadge
                icon={PlayCircle}
                label="In progress"
                value={
                  e.sessions.started -
                  e.sessions.completed -
                  e.sessions.abandoned
                }
                tone="default"
              />
              <SessionStatBadge
                icon={XCircle}
                label="Abandoned"
                value={e.sessions.abandoned}
                tone="warning"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <FileText className="h-4 w-4 text-muted-foreground" />
              Material engagement
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-semibold tabular-nums">
                {e.materialViews.totalViews}
              </span>
              <span className="text-sm text-muted-foreground">
                {e.materialViews.uniqueStudents} unique student
                {e.materialViews.uniqueStudents === 1 ? "" : "s"}
              </span>
            </div>
            <p className="text-xs text-muted-foreground -mt-1">
              Material opens · last 14 days
            </p>
            {e.materialViews.topMaterials.length > 0 ? (
              <div className="space-y-1.5 pt-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Most opened
                </p>
                {e.materialViews.topMaterials.map((m) => (
                  <Link
                    key={m.materialId}
                    href={`/professor/materials?courseId=${courseId}&focus=${m.materialId}`}
                    className="flex items-center justify-between text-sm py-1 hover:text-primary transition-colors group"
                  >
                    <span className="truncate min-w-0">{m.title}</span>
                    <span className="ml-3 shrink-0 text-xs text-muted-foreground tabular-nums">
                      {m.views} {m.views === 1 ? "view" : "views"}
                      <ArrowRight className="ml-1 h-3 w-3 inline opacity-0 group-hover:opacity-100 transition-opacity" />
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground pt-2">
                No material views in the last 14 days.
              </p>
            )}
            <div className="pt-2 mt-2 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Lightbulb className="h-3.5 w-3.5" />
                Explanations viewed
              </span>
              <span className="font-medium tabular-nums text-foreground">
                {e.explanationViews}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: typeof Activity;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <Card>
      <CardContent className="py-4">
        <div className="flex items-center gap-2 mb-1.5">
          <Icon className="h-4 w-4 text-muted-foreground" />
          <p className="text-xs uppercase tracking-wide text-muted-foreground font-medium">
            {label}
          </p>
        </div>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>
      </CardContent>
    </Card>
  );
}

function SessionStatBadge({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof CheckCircle2;
  label: string;
  value: number;
  tone: "success" | "warning" | "default";
}) {
  const toneClass =
    tone === "success"
      ? "text-success"
      : tone === "warning"
        ? "text-warning"
        : "text-muted-foreground";
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-border/60 py-2">
      <Icon className={`h-4 w-4 mb-1 ${toneClass}`} />
      <span className="text-sm font-semibold tabular-nums">{value}</span>
      <span className="text-[10px] text-muted-foreground uppercase tracking-wide">
        {label}
      </span>
    </div>
  );
}
