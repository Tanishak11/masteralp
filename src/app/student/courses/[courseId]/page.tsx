import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { MasteryCard } from "@/components/features/mastery/mastery-card";
import { StreakBadge } from "@/components/features/study-plan/streak-badge";
import {
  ArrowRight,
  BookMarked,
  Target,
  TrendingUp,
  ClipboardList,
  Zap,
  CheckCircle2,
} from "lucide-react";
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
  const pendingAssessments = assessments.filter((a) => !completedAssessmentIds.has(a.id));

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

  return (
    <>
      <PageHeader
        title={enrollment.course.title}
        description={`${enrollment.course.code} · ${enrollment.course.term} · ${enrollment.course.professor.name}`}
      />

      {/* Quick stats */}
      <div className="grid grid-cols-2 gap-3 mb-6 lg:grid-cols-4">
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center gap-2 mb-1">
              <ClipboardList className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Completed</span>
            </div>
            <p className="text-xl font-semibold">{attempts.length}/{assessments.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Average</span>
            </div>
            <p className="text-xl font-semibold">
              {avgScore != null ? `${avgScore}%` : "\u2014"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center gap-2 mb-1">
              <Target className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Concepts mastered</span>
            </div>
            <p className="text-xl font-semibold">
              {masteredCount}/{conceptMastery.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Zap className="h-4 w-4 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">Streak</span>
                </div>
                <p className="text-xl font-semibold">{streak?.currentStreak ?? 0}d</p>
              </div>
              <StreakBadge streak={streak?.currentStreak ?? 0} />
            </div>
          </CardContent>
        </Card>
      </div>

      {trendData.length >= 2 && (
        <div className="mb-6">
          <PerformanceTrend data={trendData} title="Your score trend" />
        </div>
      )}

      <div className="mb-6">
        <CourseLeaderboard courseId={courseId} />
      </div>

      {/* Study plan progress */}
      {studyPlan && (
        <Card className="mb-6 border-primary/20 bg-primary/[0.02]">
          <CardContent className="py-5">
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
                href="/student/study-plan"
                className="text-sm font-medium text-primary hover:underline inline-flex items-center gap-1"
              >
                Open plan
                <ArrowRight className="h-3.5 w-3.5" />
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
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <Target className="h-4 w-4" />
              Concept mastery
            </CardTitle>
          </CardHeader>
          <CardContent>
            {conceptMastery.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">
                Complete an assessment to see your concept mastery here.
              </p>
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
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            )}
            {misconceptionCount > 0 && (
              <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                {misconceptionCount} concept{misconceptionCount !== 1 ? "s" : ""} with misconceptions detected
              </div>
            )}
            {unstableCount > 0 && (
              <div className="mt-2 rounded-lg bg-yellow-50 p-3 text-sm text-yellow-700">
                {unstableCount} concept{unstableCount !== 1 ? "s" : ""} with unstable understanding
              </div>
            )}
          </CardContent>
        </Card>

        {/* Assessments list */}
        <div className="space-y-6">
          {pendingAssessments.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-medium flex items-center gap-2">
                  <ClipboardList className="h-4 w-4" />
                  Available assessments
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {pendingAssessments.map((a) => (
                    <Link
                      key={a.id}
                      href={`/student/assessments/${a.id}`}
                      className="flex items-center justify-between rounded-lg border p-3 transition-colors hover:bg-muted/30"
                    >
                      <div>
                        <p className="text-sm font-medium">{a.title}</p>
                        {a.closesAt && (
                          <p className="text-xs text-muted-foreground">
                            Due {new Date(a.closesAt).toLocaleDateString()}
                          </p>
                        )}
                      </div>
                      <Badge variant="secondary" className="text-xs capitalize">
                        {a.type.toLowerCase()}
                      </Badge>
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-medium flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                Completed ({attempts.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {attempts.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  No completed assessments yet.
                </p>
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
                            ? "text-green-600"
                            : (a.percentage ?? 0) >= 50
                            ? "text-amber-600"
                            : "text-red-600"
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
    </>
  );
}
