import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MasteryCard } from "@/components/features/mastery/mastery-card";
import { StreakBadge } from "@/components/features/study-plan/streak-badge";
import { WelcomeTour } from "@/components/features/onboarding/welcome-tour";
import { StatCard } from "@/components/layout/stat-card";
import {
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  TrendingUp,
  Zap,
  Target,
  ArrowRight,
  MessageSquare,
  FileText,
  Flame,
} from "lucide-react";
import Link from "next/link";

export default async function StudentDashboard() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { onboardedAt: true },
  });

  if (!user?.onboardedAt) {
    redirect("/onboarding");
  }

  const [
    enrollments,
    recentAttempts,
    gradedAggregate,
    gradedCount,
    upcomingAssessments,
    studyPlans,
    streaks,
    misconceptions,
    activeInterventions,
    weeklyAttempts,
  ] = await Promise.all([
    db.enrollment.findMany({
      where: { studentId: session.user.id },
      include: {
        course: {
          include: {
            assessments: {
              where: { status: "PUBLISHED" },
              select: { id: true, title: true },
            },
          },
        },
      },
    }),
    db.assessmentAttempt.findMany({
      where: { studentId: session.user.id, status: "GRADED" },
      include: {
        assessment: {
          select: {
            title: true,
            type: true,
            courseId: true,
            course: { select: { title: true } },
          },
        },
      },
      orderBy: { submittedAt: "desc" },
      take: 5,
    }),
    db.assessmentAttempt.aggregate({
      where: {
        studentId: session.user.id,
        status: "GRADED",
        percentage: { not: null },
      },
      _avg: { percentage: true },
    }),
    db.assessmentAttempt.count({
      where: { studentId: session.user.id, status: "GRADED" },
    }),
    db.assessment.findMany({
      where: {
        status: "PUBLISHED",
        course: {
          enrollments: { some: { studentId: session.user.id } },
        },
        attempts: {
          none: {
            studentId: session.user.id,
            status: "GRADED",
          },
        },
      },
      include: {
        course: { select: { title: true, code: true } },
      },
      orderBy: [{ closesAt: "asc" }, { publishedAt: "desc" }],
      take: 8,
    }),
    db.studyPlan.findMany({
      where: { studentId: session.user.id, status: "ACTIVE" },
      include: {
        course: { select: { id: true, title: true, code: true } },
        missions: {
          where: { status: { in: ["PENDING", "IN_PROGRESS"] } },
          include: { items: { orderBy: { sortOrder: "asc" } } },
          orderBy: { sortOrder: "asc" },
          take: 3,
        },
      },
    }),
    db.studentStreak.findMany({
      where: { studentId: session.user.id },
    }),
    db.conceptMastery.findMany({
      where: {
        studentId: session.user.id,
        hasMisconceptions: true,
      },
      include: {
        concept: { select: { name: true } },
        course: { select: { title: true } },
      },
      take: 5,
    }),
    db.intervention.findMany({
      where: {
        studentId: session.user.id,
        status: "ACTIVE",
      },
      include: {
        teacher: { select: { name: true } },
        course: { select: { title: true, code: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
    db.assessmentAttempt.findMany({
      where: {
        studentId: session.user.id,
        status: "GRADED",
        submittedAt: { gte: new Date(new Date().getTime() - 7 * 24 * 60 * 60 * 1000) },
      },
      select: { percentage: true, submittedAt: true },
    }),
  ]);

  const [materialCount, readyMaterialCount] = await Promise.all([
    db.material.count({ where: { userId: session.user.id! } }),
    db.material.count({ where: { userId: session.user.id!, processingStatus: "READY" } }),
  ]);

  const weeklyAvg = weeklyAttempts.length > 0
    ? Math.round(weeklyAttempts.reduce((s, a) => s + (a.percentage ?? 0), 0) / weeklyAttempts.length)
    : null;

  const avgScore =
    gradedAggregate._avg.percentage != null
      ? Math.round(gradedAggregate._avg.percentage)
      : null;

  const topStreak = streaks.reduce(
    (max, s) => (s.currentStreak > max ? s.currentStreak : max),
    0
  );

  const todaysMissions = studyPlans.flatMap((p) => p.missions).slice(0, 3);
  const hasActivePlan = studyPlans.length > 0;

  return (
    <div className="space-y-6">
      <WelcomeTour />

      {/* Hero greeting with streak */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Welcome back, {session.user.name?.split(" ")[0] ?? "Student"}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {hasActivePlan
              ? `You have ${todaysMissions.length} mission${todaysMissions.length !== 1 ? "s" : ""} to work on today.`
              : "Here\u2019s your learning overview."}
          </p>
        </div>
        <StreakBadge streak={topStreak} />
      </div>

      {/* Today's Plan - primary action center */}
      {hasActivePlan && todaysMissions.length > 0 && (
        <Card className="overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-primary via-primary/60 to-transparent" />
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10">
                <Zap className="h-3.5 w-3.5 text-primary" />
              </div>
              <CardTitle className="text-sm font-semibold">Today&apos;s Plan</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {todaysMissions.map((mission) => {
              const completedItems = mission.items.filter((i) => i.isCompleted).length;
              const totalItems = mission.items.length;
              const pct = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;
              return (
                <div
                  key={mission.id}
                  className="flex items-center gap-3 rounded-lg border bg-background/50 p-3 transition-colors hover:bg-muted/30"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/8">
                    {mission.type === "MISCONCEPTION_CORRECTION" ? (
                      <Target className="h-4 w-4 text-destructive" />
                    ) : mission.type === "PRACTICE_DRILL" ? (
                      <BookOpen className="h-4 w-4 text-info" />
                    ) : (
                      <Zap className="h-4 w-4 text-warning" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-sm truncate">{mission.title}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden max-w-24">
                        <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-[11px] text-muted-foreground tabular-nums">{completedItems}/{totalItems}</span>
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Link
                href="/student/study-plan"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
              >
                View full study plan
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/student/study-plan/focus"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Focus areas
              </Link>
              <Link
                href="/student/study-plan/practice"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Practice
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Teacher messages */}
      {activeInterventions.length > 0 && (
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center gap-2 mb-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-100 dark:bg-purple-900/30">
                <MessageSquare className="h-3.5 w-3.5 text-purple-600" />
              </div>
              <p className="text-sm font-semibold flex-1">Messages from your professors</p>
              <Badge variant="secondary" className="text-xs">
                {activeInterventions.length} new
              </Badge>
            </div>
            <div className="space-y-2">
              {activeInterventions.map((intervention) => (
                <div
                  key={intervention.id}
                  className="rounded-lg border bg-background/50 p-3"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-medium">{intervention.title}</span>
                    <span className="text-xs text-muted-foreground">
                      from {intervention.teacher.name}
                    </span>
                  </div>
                  {intervention.message && (
                    <p className="text-sm text-muted-foreground line-clamp-2">
                      {intervention.message}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground mt-1">
                    {intervention.course.code}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Misconception alerts */}
      {misconceptions.length > 0 && (
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center gap-2 mb-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-destructive/10">
                <Target className="h-3.5 w-3.5 text-destructive" />
              </div>
              <p className="text-sm font-semibold">Needs your attention</p>
            </div>
            <div className="space-y-3">
              {misconceptions.map((m) => (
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
            <Link
              href="/student/progress"
              className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              View all mastery progress
              <ArrowRight className="h-3 w-3" />
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Courses" value={enrollments.length} icon={BookOpen} href="/student/courses" />
        <StatCard label="Completed" value={gradedCount} icon={ClipboardCheck} href="/student/assessments" />
        <StatCard label="Average" value={avgScore != null ? `${avgScore}%` : "\u2014"} icon={TrendingUp} href="/student/progress" />
        <StatCard label="Streak" value={topStreak > 0 ? `${topStreak}d` : "\u2014"} icon={Flame} />
      </div>

      {/* Materials + Weekly summary row */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {weeklyAttempts.length > 0 && (
          <Card>
            <CardContent className="py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-success/10 shrink-0">
                  <TrendingUp className="h-5 w-5 text-success" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">This week</p>
                  <p className="text-xs text-muted-foreground">
                    {weeklyAttempts.length} assessment{weeklyAttempts.length !== 1 ? "s" : ""} completed
                    {weeklyAvg != null && <> &middot; <span className="font-semibold text-foreground">{weeklyAvg}% avg</span></>}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-info/10 shrink-0">
                <FileText className="h-5 w-5 text-info" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">Materials</p>
                <p className="text-xs text-muted-foreground">
                  {materialCount === 0
                    ? "Upload materials to generate study plans and quizzes"
                    : `${readyMaterialCount} material${readyMaterialCount !== 1 ? "s" : ""} ready`}
                </p>
              </div>
              <Link
                href="/student/materials"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline shrink-0"
              >
                {materialCount === 0 ? "Upload" : "View"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent results & upcoming */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">
              Recent Results
            </CardTitle>
          </CardHeader>
          <CardContent>
            {recentAttempts.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-10 text-center">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-muted">
                  <GraduationCap className="h-5 w-5 text-muted-foreground" />
                </div>
                <p className="text-sm font-medium">No results yet</p>
                <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                  Complete an assessment to see your scores and feedback here.
                </p>
                <Link
                  href="/student/assessments"
                  className="mt-4 text-sm font-medium text-primary hover:underline"
                >
                  Browse assessments
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {recentAttempts.map((attempt) => (
                  <li key={attempt.id}>
                    <Link
                      href={`/student/assessments/${attempt.assessmentId}/results/${attempt.id}`}
                      className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {attempt.assessment.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {attempt.assessment.course.title}
                          {attempt.submittedAt
                            ? ` \u00B7 ${new Date(attempt.submittedAt).toLocaleDateString()}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {attempt.percentage != null ? (
                          <span
                            className={`text-sm font-semibold tabular-nums ${
                              attempt.percentage >= 70
                                ? "text-success"
                                : attempt.percentage >= 50
                                  ? "text-warning"
                                  : "text-destructive"
                            }`}
                          >
                            {Math.round(attempt.percentage)}%
                          </span>
                        ) : null}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">
              Upcoming Assessments
            </CardTitle>
          </CardHeader>
          <CardContent>
            {upcomingAssessments.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-10 text-center">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-muted">
                  <ClipboardCheck className="h-5 w-5 text-muted-foreground" />
                </div>
                <p className="text-sm font-medium">You&apos;re all caught up</p>
                <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                  No open assessments right now. Check back later.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {upcomingAssessments.map((a) => (
                  <li key={a.id}>
                    <Link
                      href={`/student/assessments/${a.id}`}
                      className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{a.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {a.course.code} &middot; {a.course.title}
                          {a.closesAt
                            ? ` \u00B7 Due ${new Date(a.closesAt).toLocaleDateString()}`
                            : ""}
                        </p>
                      </div>
                      <Badge variant="secondary" className="shrink-0 capitalize text-xs">
                        {a.type.toLowerCase()}
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
