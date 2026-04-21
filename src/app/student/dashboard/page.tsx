import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MasteryCard } from "@/components/features/mastery/mastery-card";
import { StreakBadge } from "@/components/features/study-plan/streak-badge";
import { WelcomeTour } from "@/components/features/onboarding/welcome-tour";
import { StatCard } from "@/components/layout/stat-card";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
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
    <div className="space-y-8">
      <WelcomeTour />

      <PageHeader
        title={`Welcome back, ${session.user.name?.split(" ")[0] ?? "Student"}`}
        description={
          hasActivePlan
            ? `You have ${todaysMissions.length} mission${todaysMissions.length !== 1 ? "s" : ""} waiting.`
            : "Here's your learning overview."
        }
      >
        <StreakBadge streak={topStreak} />
      </PageHeader>

      {/* Continue Studying CTA — the single most prominent action */}
      {hasActivePlan && (
        <Link
          href="/student/study-plan"
          className="block rounded-2xl bg-gradient-to-br from-primary to-primary/80 p-5 text-white shadow-lg hover:shadow-xl transition-shadow animate-in-up"
        >
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm">
              <Zap className="h-6 w-6" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-lg font-bold">Continue studying</p>
              <p className="text-sm text-white/70">
                {todaysMissions.length > 0
                  ? `${todaysMissions.length} mission${todaysMissions.length !== 1 ? "s" : ""} waiting`
                  : "Pick up where you left off"}
                {topStreak >= 2 ? ` · ${topStreak}-day streak` : ""}
              </p>
            </div>
            <ArrowRight className="h-5 w-5 text-white/60 shrink-0" />
          </div>
        </Link>
      )}

      {/* Today's Plan */}
      {hasActivePlan && todaysMissions.length > 0 && (
        <div className="masteralp-card overflow-hidden animate-in-up stagger-1">
          <div className="h-1 bg-gradient-to-r from-primary via-primary/50 to-transparent" />
          <div className="p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/8">
                <Zap className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h2 className="text-base font-bold">Today&apos;s Plan</h2>
                <p className="text-[11px] text-muted-foreground">{todaysMissions.length} {todaysMissions.length === 1 ? "mission" : "missions"} to complete</p>
              </div>
            </div>

            <div className="space-y-2">
              {todaysMissions.map((mission) => {
                const completedItems = mission.items.filter((i) => i.isCompleted).length;
                const totalItems = mission.items.length;
                const pct = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;
                return (
                  <Link key={mission.id} href="/student/study-plan"
                    className="mission-card flex items-center gap-3 border-l-4 border-l-primary/30 hover:border-l-primary">
                    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      mission.type === "MISCONCEPTION_CORRECTION" ? "bg-destructive/8" : mission.type === "PRACTICE_DRILL" ? "bg-info/8" : "bg-warning/8"
                    }`}>
                      {mission.type === "MISCONCEPTION_CORRECTION" ? <Target className="h-4 w-4 text-destructive" /> : mission.type === "PRACTICE_DRILL" ? <BookOpen className="h-4 w-4 text-info" /> : <Zap className="h-4 w-4 text-warning" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm truncate">{mission.title}</p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden max-w-32">
                          <div className="h-full bg-primary rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-[10px] text-muted-foreground font-medium tabular-nums">{completedItems}/{totalItems}</span>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground/30 shrink-0" />
                  </Link>
                );
              })}
            </div>

            <div className="flex items-center gap-4 pt-4 mt-2 border-t border-border/50">
              <Link href="/student/study-plan" className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline">
                Open study plan <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link href="/student/study-plan/practice" className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors">Practice lab</Link>
            </div>
          </div>
        </div>
      )}

      {/* Teacher messages */}
      {activeInterventions.length > 0 && (
        <div className="masteralp-card overflow-hidden animate-in-up stagger-2">
          <div className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-info/8 shrink-0">
                <MessageSquare className="h-5 w-5 text-info" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-bold">Professor Messages</p>
                <p className="text-[11px] text-muted-foreground">{activeInterventions.length} new</p>
              </div>
            </div>
            <div className="space-y-2">
              {activeInterventions.map((intervention) => (
                <div key={intervention.id} className="rounded-xl border border-info/15 bg-info/3 p-3.5">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-semibold">{intervention.title}</span>
                    <span className="text-[11px] text-muted-foreground">· {intervention.teacher.name}</span>
                  </div>
                  {intervention.message && <p className="text-sm text-muted-foreground line-clamp-2">{intervention.message}</p>}
                  <p className="text-[10px] text-muted-foreground/60 mt-1.5 font-medium">{intervention.course.code}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Misconception alerts */}
      {misconceptions.length > 0 && (
        <div className="masteralp-card overflow-hidden animate-in-up stagger-3">
          <div className="h-0.5 bg-gradient-to-r from-destructive/60 to-transparent" />
          <div className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-destructive/8 shrink-0">
                <Target className="h-5 w-5 text-destructive" />
              </div>
              <div>
                <p className="text-sm font-bold">Needs Your Attention</p>
                <p className="text-[11px] text-muted-foreground">{misconceptions.length} misconception{misconceptions.length !== 1 ? "s" : ""} detected</p>
              </div>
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
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"
            >
              View all mastery progress
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Courses" value={enrollments.length} icon={BookOpen} href="/student/courses" iconClassName="bg-primary/8 text-primary" />
        <StatCard label="Completed" value={gradedCount} icon={ClipboardCheck} href="/student/assessments" iconClassName="bg-success/8 text-success" />
        <StatCard
          label="Average"
          value={avgScore != null ? `${avgScore}%` : "\u2014"}
          icon={TrendingUp}
          href="/student/progress"
          iconClassName="bg-info/8 text-info"
          trend={weeklyAvg != null ? { value: `${weeklyAvg}% this week`, positive: weeklyAvg >= (avgScore ?? 0) } : undefined}
        />
        <StatCard label="Streak" value={topStreak > 0 ? `${topStreak} days` : "\u2014"} icon={Flame} iconClassName="bg-warning/8 text-warning" />
      </div>

      {/* Materials + Weekly summary row */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {weeklyAttempts.length > 0 && (
          <Card>
            <CardContent>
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
          <CardContent>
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
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent results & upcoming */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="masteralp-card overflow-hidden">
          <div className="p-6">
            <h2 className="text-base font-bold mb-4">Recent Results</h2>
            {recentAttempts.length === 0 ? (
              <EmptyState
                icon={GraduationCap}
                title="No results yet"
                description="Complete an assessment to see your scores and feedback here."
                action={{ label: "Browse assessments", href: "/student/assessments" }}
                compact
                bordered
              />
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
          </div>
        </div>

        <div className="masteralp-card overflow-hidden">
          <div className="p-6">
            <h2 className="text-base font-bold mb-4">Upcoming Assessments</h2>
            {upcomingAssessments.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="You're all caught up"
                description="No open assessments right now. Check back later."
                compact
                bordered
              />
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
          </div>
        </div>
      </div>
    </div>
  );
}
