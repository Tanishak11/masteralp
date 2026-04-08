import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import { format } from "date-fns";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  BarChart3,
  Users,
  TrendingUp,
  BookOpen,
  Target,
  RefreshCcw,
} from "lucide-react";
import { InsightsCharts } from "@/components/features/insights/insights-charts";
import { AnalyticsDownloadButtons } from "@/components/features/analytics/analytics-download-buttons";

export default async function CourseAnalyticsPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: session.user.id },
    select: { id: true, title: true, code: true, term: true },
  });

  if (!course) notFound();

  const [
    enrollmentCount,
    assessmentsCount,
    retakeVersions,
    allAttempts,
    enrollments,
  ] = await Promise.all([
    db.enrollment.count({ where: { courseId } }),
    db.assessment.count({ where: { courseId } }),
    db.retakeVersion.count({ where: { assessment: { courseId } } }),
    db.assessmentAttempt.findMany({
      where: {
        assessment: { courseId },
        status: "GRADED",
      },
      include: {
        assessment: { select: { title: true, courseId: true } },
        student: { select: { id: true, name: true, email: true } },
        responses: {
          include: {
            question: {
              include: {
                topics: { include: { topic: true } },
              },
            },
          },
        },
      },
    }),
    db.enrollment.findMany({
      where: { courseId },
      include: { student: { select: { id: true, name: true, email: true } } },
      orderBy: { enrolledAt: "desc" },
    }),
  ]);

  const avgScore =
    allAttempts.length > 0
      ? Math.round(
          allAttempts.reduce((sum, a) => sum + (a.percentage || 0), 0) /
            allAttempts.length
        )
      : null;

  const distribution = {
    "0-49": 0,
    "50-59": 0,
    "60-69": 0,
    "70-79": 0,
    "80-89": 0,
    "90-100": 0,
  };
  for (const a of allAttempts) {
    const p = a.percentage || 0;
    if (p < 50) distribution["0-49"]++;
    else if (p < 60) distribution["50-59"]++;
    else if (p < 70) distribution["60-69"]++;
    else if (p < 80) distribution["70-79"]++;
    else if (p < 90) distribution["80-89"]++;
    else distribution["90-100"]++;
  }

  const distributionData = Object.entries(distribution).map(([range, count]) => ({
    range,
    count,
  }));

  const topicPerf = new Map<
    string,
    { name: string; correct: number; total: number }
  >();
  for (const attempt of allAttempts) {
    for (const response of attempt.responses) {
      for (const { topic } of response.question.topics) {
        const existing = topicPerf.get(topic.id) || {
          name: topic.name,
          correct: 0,
          total: 0,
        };
        existing.total++;
        if (response.isCorrect) existing.correct++;
        topicPerf.set(topic.id, existing);
      }
    }
  }

  const topicData = Array.from(topicPerf.values())
    .map((t) => ({
      name: t.name,
      mastery: t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0,
      responses: t.total,
    }))
    .sort((a, b) => a.mastery - b.mastery);

  const assessmentPerf = new Map<string, { title: string; scores: number[] }>();
  for (const a of allAttempts) {
    const existing = assessmentPerf.get(a.assessment.title) || {
      title: a.assessment.title,
      scores: [],
    };
    existing.scores.push(a.percentage || 0);
    assessmentPerf.set(a.assessment.title, existing);
  }

  const assessmentData = Array.from(assessmentPerf.values()).map((a) => ({
    name: a.title.length > 25 ? `${a.title.slice(0, 25)}…` : a.title,
    average: Math.round(a.scores.reduce((s, v) => s + v, 0) / a.scores.length),
    submissions: a.scores.length,
  }));

  const studentStats = new Map<
    string,
    {
      name: string;
      email: string;
      scores: number[];
      lastSubmitted: Date | null;
    }
  >();

  for (const a of allAttempts) {
    const existing = studentStats.get(a.student.id) || {
      name: a.student.name,
      email: a.student.email,
      scores: [],
      lastSubmitted: null as Date | null,
    };
    existing.scores.push(a.percentage || 0);
    if (a.submittedAt) {
      if (
        !existing.lastSubmitted ||
        a.submittedAt > existing.lastSubmitted
      ) {
        existing.lastSubmitted = a.submittedAt;
      }
    }
    studentStats.set(a.student.id, existing);
  }

  const performanceRows = enrollments.map((e) => {
    const stats = studentStats.get(e.student.id);
    const avg = stats?.scores.length
      ? Math.round(
          stats.scores.reduce((s, v) => s + v, 0) / stats.scores.length
        )
      : null;
    return {
      studentId: e.student.id,
      name: e.student.name,
      email: e.student.email,
      enrolledAt: e.enrolledAt,
      attempts: stats?.scores.length ?? 0,
      avg,
      lastSubmitted: stats?.lastSubmitted ?? null,
    };
  });

  performanceRows.sort((a, b) => {
    if (a.avg == null && b.avg == null) return a.name.localeCompare(b.name);
    if (a.avg == null) return 1;
    if (b.avg == null) return -1;
    return a.avg - b.avg;
  });

  return (
    <>
      <PageHeader
        title="Course analytics"
        description={`${course.code} · ${course.term} — performance for this cohort only.`}
      />

      <div className="flex gap-2 mb-6">
        <AnalyticsDownloadButtons courseId={courseId} />
      </div>

      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[
          { label: "Enrolled", value: enrollmentCount, icon: Users },
          { label: "Assessments", value: assessmentsCount, icon: Target },
          { label: "Graded attempts", value: allAttempts.length, icon: BarChart3 },
          { label: "Avg. score", value: avgScore != null ? `${avgScore}%` : "—", icon: TrendingUp },
          { label: "Retakes", value: retakeVersions, icon: RefreshCcw },
        ].map((stat) => (
          <Card key={stat.label} className="border-border/80 shadow-sm">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">{stat.label}</p>
                  <p className="mt-1 text-2xl font-semibold">{stat.value}</p>
                </div>
                <stat.icon className="h-5 w-5 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <InsightsCharts
        distributionData={distributionData}
        topicData={topicData}
        assessmentData={assessmentData}
      />

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="border-border/80 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-medium">
              <BookOpen className="h-4 w-4" />
              Topic mastery (this course)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {topicData.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No topic-tagged responses yet. Link topics to questions to see
                mastery here.
              </p>
            ) : (
              <div className="space-y-4">
                {topicData.map((topic) => (
                  <div key={topic.name}>
                    <div className="mb-1.5 flex items-center justify-between text-sm">
                      <span className="font-medium">{topic.name}</span>
                      <span
                        className={
                          topic.mastery < 50
                            ? "text-red-600"
                            : topic.mastery < 70
                              ? "text-amber-600"
                              : "text-green-600"
                        }
                      >
                        {topic.mastery}%
                      </span>
                    </div>
                    <Progress value={topic.mastery} className="h-2" />
                    <p className="mt-1 text-xs text-muted-foreground">
                      {topic.responses} response{topic.responses !== 1 ? "s" : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-medium">
              Score snapshot
            </CardTitle>
            <p className="text-sm font-normal text-muted-foreground">
              Distribution matches the chart above; use the table for per-student
              detail.
            </p>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {distributionData.map(({ range, count }) => (
                <div
                  key={range}
                  className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm"
                >
                  <span className="text-muted-foreground">{range}%</span>
                  <span className="font-medium">{count}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6 border-border/80 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base font-medium">
            Student performance
          </CardTitle>
          <p className="text-sm font-normal text-muted-foreground">
            Enrolled learners and their graded work in this course.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {performanceRows.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-muted-foreground">
              No students enrolled yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <th className="px-6 py-3">Student</th>
                    <th className="px-4 py-3">Enrolled</th>
                    <th className="px-4 py-3">Attempts</th>
                    <th className="px-4 py-3">Avg. score</th>
                    <th className="px-6 py-3">Last graded</th>
                  </tr>
                </thead>
                <tbody>
                  {performanceRows.map((row) => (
                    <tr
                      key={row.studentId}
                      className="border-b border-border/60 last:border-0"
                    >
                      <td className="px-6 py-3">
                        <p className="font-medium">{row.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {row.email}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {format(row.enrolledAt, "MMM d, yyyy")}
                      </td>
                      <td className="px-4 py-3">{row.attempts}</td>
                      <td className="px-4 py-3">
                        {row.avg != null ? (
                          <Badge
                            variant={
                              row.avg < 60
                                ? "destructive"
                                : row.avg < 80
                                  ? "secondary"
                                  : "default"
                            }
                          >
                            {row.avg}%
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-6 py-3 text-muted-foreground">
                        {row.lastSubmitted
                          ? format(row.lastSubmitted, "MMM d, yyyy")
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
