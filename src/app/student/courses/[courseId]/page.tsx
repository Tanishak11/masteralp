import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { MasteryCard } from "@/components/features/mastery/mastery-card";
import { StreakBadge } from "@/components/features/study-plan/streak-badge";
import { StatCard } from "@/components/layout/stat-card";
import { EmptyState } from "@/components/layout/empty-state";
import { getWeekOverview } from "@/lib/services/syllabus-week-overview";
import { WeekFirstClassHome } from "./_week-first-class-home";
import {
  ArrowRight,
  BookMarked,
  Target,
  TrendingUp,
  ClipboardList,
  Flame,
  CheckCircle2,
  AlertCircle,
  Zap,
  ChevronRight,
  FolderOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PerformanceTrend } from "@/components/features/analytics/performance-trend";
import { CourseLeaderboard } from "@/components/features/courses/course-leaderboard";

const PROGRESS_LABELS: Record<string, string> = {
  BASELINE_ESTABLISHED: "Starting point captured",
  GAPS_IDENTIFIED: "Focus areas identified",
  FOCUSED_PRACTICE: "Working through your plan",
  PROGRESS_SHOWING: "Improvement confirmed",
  OUTCOME_CONFIRMED: "Mastery achieved",
};

export default async function StudentCourseDetailPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;

  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId, studentId: session.user.id },
    },
    include: {
      course: {
        select: {
          title: true,
          code: true,
          term: true,
          professor: { select: { name: true } },
        },
      },
    },
  });

  if (!enrollment) notFound();

  const [
    assessments,
    attempts,
    conceptMastery,
    ,
    studyPlan,
    streak,
  ] = await Promise.all([
    db.assessment.findMany({
      where: { courseId, status: "PUBLISHED" },
      select: { id: true, title: true, type: true, closesAt: true },
      orderBy: { publishedAt: "desc" },
    }),
    db.assessmentAttempt.findMany({
      where: { studentId: session.user.id, assessment: { courseId }, status: "GRADED" },
      select: {
        id: true,
        assessmentId: true,
        percentage: true,
        submittedAt: true,
        assessment: { select: { title: true, type: true } },
      },
      orderBy: { submittedAt: "desc" },
    }),
    db.conceptMastery.findMany({
      where: { studentId: session.user.id, courseId },
      include: { concept: { select: { name: true } } },
      orderBy: { score: "asc" },
    }),
    db.topicMastery.findMany({
      where: { studentId: session.user.id, courseId },
      include: { topic: { select: { name: true } } },
      orderBy: { score: "asc" },
    }),
    db.studyPlan.findUnique({
      where: { studentId_courseId: { studentId: session.user.id, courseId } },
      include: {
        missions: { select: { id: true, status: true } },
      },
    }),
    db.studentStreak.findUnique({
      where: { studentId_courseId: { studentId: session.user.id, courseId } },
    }),
  ]);

  const avgScore = attempts.length > 0
    ? Math.round(attempts.reduce((s, a) => s + (a.percentage ?? 0), 0) / attempts.length)
    : null;

  const completedAssessmentIds = new Set(attempts.map((a) => a.assessmentId));
  // Safe in a Next.js server component: this file has no "use client" so
  // it renders per-request on the server. `Date.now()` is fresh each
  // request, not a re-render. The `react-hooks/purity` rule is a client-
  // side invariant and doesn't apply here.
  // eslint-disable-next-line react-hooks/purity
  const nowMs = Date.now();
  const pendingAssessments = assessments
    .filter((a) => !completedAssessmentIds.has(a.id))
    .map((a) => {
      const closesAt = a.closesAt ? new Date(a.closesAt) : null;
      const daysUntil = closesAt
        ? Math.ceil((closesAt.getTime() - nowMs) / (1000 * 60 * 60 * 24))
        : null;
      return {
        ...a,
        daysUntil,
        isOverdue: daysUntil !== null && daysUntil < 0,
        isDueSoon: daysUntil !== null && daysUntil >= 0 && daysUntil <= 3,
      };
    });

  const misconceptionCount = conceptMastery.filter((m) => m.hasMisconceptions).length;
  const unstableCount = conceptMastery.filter((m) => m.isUnstable && !m.hasMisconceptions).length;
  const masteredCount = conceptMastery.filter((m) => m.level === "MASTERED").length;

  const planMissions = studyPlan?.missions ?? [];
  const completedMissions = planMissions.filter((m) => m.status === "COMPLETED").length;
  const planProgress = planMissions.length > 0
    ? Math.round((completedMissions / planMissions.length) * 100)
    : 0;

  const trendData = [...attempts]
    .sort((a, b) => new Date(a.submittedAt ?? 0).getTime() - new Date(b.submittedAt ?? 0).getTime())
    .map((a) => ({
      label: a.assessment.title.length > 15 ? a.assessment.title.slice(0, 12) + "..." : a.assessment.title,
      score: Math.round(a.percentage ?? 0),
    }));

  // ── v2 week-first home ───────────────────────────────────────────────
  // Branch on SYLLABUS_UI_MODE + published syllabus + active term.
  // getWeekOverview returns null on any of: no syllabus / not published /
  // before-term / after-term / gap between weeks. In those cases we fall
  // through to the existing v1 layout below.
  const v2Enabled =
    env.SYLLABUS_UI_MODE === "v2" && env.SYLLABUS_FEATURE === "on";
  const weekOverview = v2Enabled
    ? await getWeekOverview(courseId, "current", { studentId: session.user.id })
    : null;

  if (weekOverview) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={enrollment.course.title}
          description={`${enrollment.course.code} · ${enrollment.course.term} · ${enrollment.course.professor.name}`}
        >
          <StreakBadge streak={streak?.currentStreak ?? 0} />
        </PageHeader>

        {/* Week-first hero + agenda + mastery spotlight */}
        <WeekFirstClassHome courseId={courseId} overview={weekOverview} />

        {/* Pending assessments hero stays prominent in v2 — it's the
            "take action now" strip regardless of week framing. */}
        {pendingAssessments.length > 0 && (
          <Card className="border-2 border-primary/50 bg-gradient-to-br from-primary/5 to-primary/[0.02] shadow-md">
            <CardContent className="py-5">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 dark:bg-primary/20">
                  <Zap className="h-6 w-6 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="text-lg font-semibold">
                    {pendingAssessments.length === 1
                      ? "1 assessment waiting for you"
                      : `${pendingAssessments.length} assessments waiting for you`}
                  </h2>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {pendingAssessments.slice(0, 4).map((a) => (
                      <Link
                        key={a.id}
                        href={`/student/assessments/${a.id}`}
                        className={`group flex items-center justify-between gap-3 rounded-lg border-2 bg-background p-3 transition-all hover:border-primary hover:shadow-md ${
                          a.isOverdue
                            ? "border-destructive/50"
                            : a.isDueSoon
                              ? "border-warning/50"
                              : "border-border"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold truncate">{a.title}</p>
                          <div className="mt-0.5 flex items-center gap-2 text-xs">
                            <Badge variant="secondary" className="h-5 px-1.5 text-[10px] capitalize">
                              {a.type.toLowerCase()}
                            </Badge>
                            {a.isOverdue && (
                              <span className="inline-flex items-center gap-0.5 text-destructive font-medium">
                                <AlertCircle className="h-3 w-3" />
                                Overdue
                              </span>
                            )}
                            {a.isDueSoon && !a.isOverdue && a.daysUntil !== null && (
                              <span className="inline-flex items-center gap-0.5 text-warning font-medium">
                                <AlertCircle className="h-3 w-3" />
                                Due in {a.daysUntil}
                                {a.daysUntil === 0 ? " (today)" : "d"}
                              </span>
                            )}
                          </div>
                        </div>
                        <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0 group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="flex items-center gap-4 py-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Assignments</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Read the brief, join your group, and submit your work.
              </p>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href={`/student/courses/${courseId}/assignments`}>
                View assignments
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <CourseLeaderboard courseId={courseId} />

        {/* Collapsed all-course progress: the prior v1 two-column grid
            (concept mastery + completed attempts) + trend chart. Default
            collapsed so the week is the hero, but one click away for
            students who want the full picture. */}
        <details className="group rounded-xl border bg-card">
          <summary className="cursor-pointer list-none px-5 py-3 text-sm font-semibold flex items-center gap-2 hover:bg-muted/30 transition-colors">
            <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" />
            All-course progress
            <span className="ml-auto text-xs font-normal text-muted-foreground">
              {attempts.length} completed · {masteredCount}/{conceptMastery.length} mastered
            </span>
          </summary>
          <div className="space-y-6 border-t p-5">
            {trendData.length >= 2 && (
              <PerformanceTrend data={trendData} title="Your score trend" />
            )}

            {/* Study plan progress */}
            {studyPlan && (
              <Card className="border-primary/20 bg-primary/[0.02]">
                <CardContent>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <BookMarked className="h-4 w-4 text-primary" />
                      <span className="text-sm font-medium">Study Plan</span>
                      {studyPlan.progressState && (
                        <Badge variant="secondary" className="text-xs font-normal">
                          {PROGRESS_LABELS[studyPlan.progressState] ?? studyPlan.progressState}
                        </Badge>
                      )}
                    </div>
                    <Link
                      href="/student/mastery-path"
                      className="text-sm font-medium text-primary hover:underline inline-flex items-center gap-1"
                    >
                      Open plan
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                  <Progress value={planProgress} className="h-2 mb-1.5" />
                  <p className="text-xs text-muted-foreground">
                    {completedMissions}/{planMissions.length} missions completed
                  </p>
                </CardContent>
              </Card>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="font-medium flex items-center gap-2">
                    <Target className="h-4 w-4" />
                    Concept mastery
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {conceptMastery.length === 0 ? (
                    <EmptyState
                      icon={Target}
                      title="No mastery data yet"
                      description="Complete an assessment to see your concept mastery here."
                      compact
                      bordered
                    />
                  ) : (
                    <div className="space-y-2">
                      {conceptMastery.slice(0, 8).map((m) => (
                        <MasteryCard
                          key={m.id}
                          name={m.concept.name}
                          score={m.score}
                          level={m.level}
                          hasMisconceptions={m.hasMisconceptions}
                          isUnstable={m.isUnstable}
                        />
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="font-medium flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" />
                    Completed ({attempts.length})
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {attempts.length === 0 ? (
                    <EmptyState
                      icon={CheckCircle2}
                      title="Nothing completed yet"
                      description="Submit an assessment and your results will appear here."
                      compact
                      bordered
                    />
                  ) : (
                    <div className="space-y-2">
                      {attempts.slice(0, 10).map((a) => (
                        <Link
                          key={a.id}
                          href={`/student/assessments/${a.assessmentId}/results/${a.id}`}
                          className="flex items-center justify-between rounded-lg border p-3 transition-colors hover:bg-muted/30"
                        >
                          <div>
                            <p className="text-sm font-medium">{a.assessment.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {a.submittedAt ? new Date(a.submittedAt).toLocaleDateString() : ""}
                            </p>
                          </div>
                          <span
                            className={`text-sm font-semibold tabular-nums ${
                              (a.percentage ?? 0) >= 70
                                ? "text-success"
                                : (a.percentage ?? 0) >= 50
                                  ? "text-warning"
                                  : "text-destructive"
                            }`}
                          >
                            {a.percentage != null ? `${Math.round(a.percentage)}%` : "\u2014"}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </details>
      </div>
    );
  }

  // ── v1 fallback (existing layout, unchanged) ────────────────────────
  return (
    <div className="space-y-6">
      <PageHeader
        title={enrollment.course.title}
        description={`${enrollment.course.code} · ${enrollment.course.term} · ${enrollment.course.professor.name}`}
      >
        <StreakBadge streak={streak?.currentStreak ?? 0} />
      </PageHeader>

      {/* Quick stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Completed"
          value={`${attempts.length}/${assessments.length}`}
          icon={ClipboardList}
        />
        <StatCard
          label="Average"
          value={avgScore != null ? `${avgScore}%` : "\u2014"}
          icon={TrendingUp}
        />
        <StatCard
          label="Concepts mastered"
          value={`${masteredCount}/${conceptMastery.length}`}
          icon={Target}
        />
        <StatCard
          label="Streak"
          value={streak?.currentStreak ? `${streak.currentStreak}d` : "\u2014"}
          icon={Flame}
        />
      </div>

      {/* Assignment hero — loud, impossible-to-miss CTA. Previously the
          pending list was tucked into a small right-column card and
          students were hunting for the assignment. */}
      {pendingAssessments.length > 0 && (
        <Card className="border-2 border-primary/50 bg-gradient-to-br from-primary/5 to-primary/[0.02] shadow-md">
          <CardContent className="py-5">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 dark:bg-primary/20">
                <Zap className="h-6 w-6 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-semibold">
                    {pendingAssessments.length === 1
                      ? "1 assessment waiting for you"
                      : `${pendingAssessments.length} assessments waiting for you`}
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
                    Take action
                  </span>
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Complete {pendingAssessments.length === 1 ? "this" : "these"}{" "}
                  to move the needle on your mastery and study plan.
                </p>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {pendingAssessments.slice(0, 4).map((a) => (
                    <Link
                      key={a.id}
                      href={`/student/assessments/${a.id}`}
                      className={`group flex items-center justify-between gap-3 rounded-lg border-2 bg-background p-3 transition-all hover:border-primary hover:shadow-md ${
                        a.isOverdue
                          ? "border-destructive/50"
                          : a.isDueSoon
                            ? "border-warning/50"
                            : "border-border"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">{a.title}</p>
                        <div className="mt-0.5 flex items-center gap-2 text-xs">
                          <Badge
                            variant="secondary"
                            className="h-5 px-1.5 text-[10px] capitalize"
                          >
                            {a.type.toLowerCase()}
                          </Badge>
                          {a.isOverdue && (
                            <span className="inline-flex items-center gap-0.5 text-destructive font-medium">
                              <AlertCircle className="h-3 w-3" />
                              Overdue
                            </span>
                          )}
                          {a.isDueSoon && !a.isOverdue && a.daysUntil !== null && (
                            <span className="inline-flex items-center gap-0.5 text-warning font-medium">
                              <AlertCircle className="h-3 w-3" />
                              Due in {a.daysUntil}
                              {a.daysUntil === 0 ? " (today)" : "d"}
                            </span>
                          )}
                          {a.daysUntil !== null && !a.isOverdue && !a.isDueSoon && a.closesAt && (
                            <span className="text-muted-foreground">
                              Due {new Date(a.closesAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0 group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                    </Link>
                  ))}
                </div>
                {pendingAssessments.length > 4 && (
                  <Button
                    variant="link"
                    className="h-auto p-0 mt-3 text-xs"
                    asChild
                  >
                    <Link href="/student/assessments">
                      View all {pendingAssessments.length} pending assessments
                      <ArrowRight className="ml-1 h-3 w-3" />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {trendData.length >= 2 && (
        <PerformanceTrend data={trendData} title="Your score trend" />
      )}

      {env.SYLLABUS_FEATURE === "on" && (
        <Card className="mb-6">
          <CardContent className="flex items-center gap-4 py-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
              <BookMarked className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Graded work</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                See everything affecting your grade — exams, projects, assignments — and start a focused study session per deliverable.
              </p>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href={`/student/courses/${courseId}/deliverables`}>
                View graded work
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <Card className="mb-6">
        <CardContent className="flex items-center gap-4 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
            <FolderOpen className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Assignments</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Read the brief, join your group, and submit your work.
            </p>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href={`/student/courses/${courseId}/assignments`}>
              View assignments
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardContent>
      </Card>

      <CourseLeaderboard courseId={courseId} />

      {/* Study plan progress */}
      {studyPlan && (
        <Card className="border-primary/20 bg-primary/[0.02]">
          <CardContent>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <BookMarked className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">Study Plan</span>
                {studyPlan.progressState && (
                  <Badge variant="secondary" className="text-xs font-normal">
                    {PROGRESS_LABELS[studyPlan.progressState] ?? studyPlan.progressState}
                  </Badge>
                )}
              </div>
              <Link
                href="/student/mastery-path"
                className="text-sm font-medium text-primary hover:underline inline-flex items-center gap-1"
              >
                Open plan
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <Progress value={planProgress} className="h-2 mb-1.5" />
            <p className="text-xs text-muted-foreground">
              {completedMissions}/{planMissions.length} missions completed
            </p>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Mastery overview */}
        <Card>
          <CardHeader>
            <CardTitle className="font-medium flex items-center gap-2">
              <Target className="h-4 w-4" />
              Concept mastery
            </CardTitle>
          </CardHeader>
          <CardContent>
            {conceptMastery.length === 0 ? (
              <EmptyState
                icon={Target}
                title="No mastery data yet"
                description="Complete an assessment to see your concept mastery here."
                compact
                bordered
              />
            ) : (
              <div className="space-y-2">
                {conceptMastery.slice(0, 8).map((m) => (
                  <MasteryCard
                    key={m.id}
                    name={m.concept.name}
                    score={m.score}
                    level={m.level}
                    hasMisconceptions={m.hasMisconceptions}
                    isUnstable={m.isUnstable}
                  />
                ))}
                {conceptMastery.length > 8 && (
                  <Link
                    href="/student/progress"
                    className="text-sm font-medium text-primary hover:underline inline-flex items-center gap-1 pt-2"
                  >
                    View all {conceptMastery.length} concepts
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
            )}
            {misconceptionCount > 0 && (
              <div className="mt-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                {misconceptionCount} concept{misconceptionCount !== 1 ? "s" : ""} with misconceptions detected
              </div>
            )}
            {unstableCount > 0 && (
              <div className="mt-2 rounded-lg bg-warning/10 p-3 text-sm text-warning">
                {unstableCount} concept{unstableCount !== 1 ? "s" : ""} with unstable understanding
              </div>
            )}
          </CardContent>
        </Card>

        {/* Assessments list — pending ones are shown in the hero above. */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="font-medium flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                Completed ({attempts.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {attempts.length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="Nothing completed yet"
                  description="Submit an assessment and your results will appear here."
                  compact
                  bordered
                />
              ) : (
                <div className="space-y-2">
                  {attempts.slice(0, 10).map((a) => (
                    <Link
                      key={a.id}
                      href={`/student/assessments/${a.assessmentId}/results/${a.id}`}
                      className="flex items-center justify-between rounded-lg border p-3 transition-colors hover:bg-muted/30"
                    >
                      <div>
                        <p className="text-sm font-medium">{a.assessment.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {a.submittedAt ? new Date(a.submittedAt).toLocaleDateString() : ""}
                        </p>
                      </div>
                      <span
                        className={`text-sm font-semibold tabular-nums ${
                          (a.percentage ?? 0) >= 70
                            ? "text-success"
                            : (a.percentage ?? 0) >= 50
                            ? "text-warning"
                            : "text-destructive"
                        }`}
                      >
                        {a.percentage != null ? `${Math.round(a.percentage)}%` : "\u2014"}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
