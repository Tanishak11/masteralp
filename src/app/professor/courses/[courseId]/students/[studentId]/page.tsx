import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { MasteryCard } from "@/components/features/mastery/mastery-card";
import { format } from "date-fns";
import {
  ArrowLeft,
  Target,
  ClipboardList,
  BookMarked,
  Send,
} from "lucide-react";
import { PerformanceTrend } from "@/components/features/analytics/performance-trend";

const PROGRESS_LABELS: Record<string, string> = {
  BASELINE_ESTABLISHED: "Starting point captured",
  GAPS_IDENTIFIED: "Focus areas identified",
  FOCUSED_PRACTICE: "Working through plan",
  PROGRESS_SHOWING: "Improvement confirmed",
  OUTCOME_CONFIRMED: "Mastery achieved",
};

export default async function StudentDetailPage({
  params,
}: {
  params: Promise<{ courseId: string; studentId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId, studentId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: session.user.id },
    select: { id: true, title: true, code: true },
  });

  if (!course) notFound();

  const [student, enrollment, attempts, conceptMastery, , studyPlan, streak, interventions] =
    await Promise.all([
      db.user.findUnique({
        where: { id: studentId },
        select: { id: true, name: true, email: true },
      }),
      db.enrollment.findUnique({
        where: { courseId_studentId: { courseId, studentId } },
        select: { enrolledAt: true },
      }),
      db.assessmentAttempt.findMany({
        where: { studentId, assessment: { courseId }, status: "GRADED" },
        include: {
          assessment: { select: { title: true, type: true } },
          responses: { select: { isCorrect: true, confidence: true } },
        },
        orderBy: { submittedAt: "desc" },
      }),
      db.conceptMastery.findMany({
        where: { studentId, courseId },
        include: { concept: { select: { name: true } } },
        orderBy: { score: "asc" },
      }),
      db.topicMastery.findMany({
        where: { studentId, courseId },
        include: { topic: { select: { name: true } } },
        orderBy: { score: "asc" },
      }),
      db.studyPlan.findUnique({
        where: { studentId_courseId: { studentId, courseId } },
        include: { missions: { select: { id: true, status: true, type: true } } },
      }),
      db.studentStreak.findUnique({
        where: { studentId_courseId: { studentId, courseId } },
      }),
      db.intervention.findMany({
        where: { studentId, courseId },
        select: { id: true, title: true, type: true, status: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);

  if (!student || !enrollment) notFound();

  const avgScore = attempts.length > 0
    ? Math.round(attempts.reduce((s, a) => s + (a.percentage ?? 0), 0) / attempts.length)
    : null;

  const allResponses = attempts.flatMap((a) => a.responses);
  const totalResponses = allResponses.length;
  const misconceptionResponses = allResponses.filter(
    (r) => !r.isCorrect && (r.confidence === "HIGH" || r.confidence === "VERY_HIGH")
  ).length;
  const misconceptionPct = totalResponses > 0
    ? Math.round((misconceptionResponses / totalResponses) * 100)
    : 0;

  const masteredCount = conceptMastery.filter(
    (m) => m.level === "MASTERED"
  ).length;

  const planMissions = studyPlan?.missions ?? [];
  const completedMissions = planMissions.filter((m) => m.status === "COMPLETED").length;

  const trendData = [...attempts]
    .sort((a, b) => new Date(a.submittedAt ?? 0).getTime() - new Date(b.submittedAt ?? 0).getTime())
    .map((a) => ({
      label: a.assessment.title.length > 15 ? a.assessment.title.slice(0, 12) + "..." : a.assessment.title,
      score: Math.round(a.percentage ?? 0),
    }));

  return (
    <>
      <div className="mb-2">
        <Link
          href={`/professor/courses/${courseId}/students`}
          className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to students
        </Link>
      </div>

      <PageHeader
        title={student.name}
        description={`${student.email} · ${course.code} · Enrolled ${format(enrollment.enrolledAt, "MMM d, yyyy")}`}
      />

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 mb-6 lg:grid-cols-5">
        <Card>
          <CardContent className="py-4">
            <p className="text-xs text-muted-foreground mb-0.5">Average</p>
            <p className={`text-xl font-semibold ${
              avgScore == null ? "" : avgScore >= 70 ? "text-green-600" : avgScore >= 50 ? "text-amber-600" : "text-red-600"
            }`}>
              {avgScore != null ? `${avgScore}%` : "\u2014"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-xs text-muted-foreground mb-0.5">Assessments</p>
            <p className="text-xl font-semibold">{attempts.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-xs text-muted-foreground mb-0.5">Mastered</p>
            <p className="text-xl font-semibold">{masteredCount}/{conceptMastery.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-xs text-muted-foreground mb-0.5">Misconceptions</p>
            <p className="text-xl font-semibold text-red-600">{misconceptionPct}%</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-xs text-muted-foreground mb-0.5">Streak</p>
            <p className="text-xl font-semibold">{streak?.currentStreak ?? 0}d</p>
          </CardContent>
        </Card>
      </div>

      {trendData.length >= 2 && (
        <div className="mb-6">
          <PerformanceTrend data={trendData} title={`${student.name.split(" ")[0]}'s score trend`} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Concept mastery */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <Target className="h-4 w-4" />
              Concept mastery
            </CardTitle>
          </CardHeader>
          <CardContent>
            {conceptMastery.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">
                No mastery data yet.
              </p>
            ) : (
              <div className="space-y-2">
                {conceptMastery.map((m) => (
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

        {/* Assessment history */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <ClipboardList className="h-4 w-4" />
              Assessment history
            </CardTitle>
          </CardHeader>
          <CardContent>
            {attempts.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">
                No completed assessments.
              </p>
            ) : (
              <div className="space-y-2">
                {attempts.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-lg border p-3"
                  >
                    <div>
                      <p className="text-sm font-medium">{a.assessment.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {a.submittedAt ? format(a.submittedAt, "MMM d, yyyy") : ""}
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
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Study plan status */}
        {studyPlan && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-medium flex items-center gap-2">
                <BookMarked className="h-4 w-4" />
                Study plan
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {studyPlan.progressState && (
                  <Badge variant="secondary" className="text-xs font-normal">
                    {PROGRESS_LABELS[studyPlan.progressState] ?? studyPlan.progressState}
                  </Badge>
                )}
                <div>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="text-muted-foreground">Progress</span>
                    <span className="font-medium">{completedMissions}/{planMissions.length}</span>
                  </div>
                  <Progress
                    value={planMissions.length > 0 ? (completedMissions / planMissions.length) * 100 : 0}
                    className="h-2"
                  />
                </div>
                <div className="flex gap-2 flex-wrap text-xs text-muted-foreground">
                  {planMissions.filter((m) => m.type === "MISCONCEPTION_CORRECTION").length > 0 && (
                    <span className="text-red-600">
                      {planMissions.filter((m) => m.type === "MISCONCEPTION_CORRECTION").length} misconception missions
                    </span>
                  )}
                  {planMissions.filter((m) => m.type === "PRACTICE_DRILL").length > 0 && (
                    <span className="text-blue-600">
                      {planMissions.filter((m) => m.type === "PRACTICE_DRILL").length} practice missions
                    </span>
                  )}
                  {planMissions.filter((m) => m.type === "GAP_FILL").length > 0 && (
                    <span className="text-amber-600">
                      {planMissions.filter((m) => m.type === "GAP_FILL").length} gap fill missions
                    </span>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Interventions */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-medium flex items-center gap-2">
                <Send className="h-4 w-4" />
                Interventions
              </CardTitle>
              <Link
                href="/professor/interventions"
                className="text-xs font-medium text-primary hover:underline"
              >
                Manage
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {interventions.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">
                No interventions sent.
              </p>
            ) : (
              <div className="space-y-2">
                {interventions.map((i) => (
                  <div
                    key={i.id}
                    className="flex items-center justify-between rounded-lg border p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium">{i.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {format(i.createdAt, "MMM d")}
                      </p>
                    </div>
                    <Badge
                      variant={
                        i.status === "ACTIVE" ? "destructive"
                          : i.status === "ACKNOWLEDGED" ? "secondary"
                          : "outline"
                      }
                      className="text-xs"
                    >
                      {i.status.toLowerCase()}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
