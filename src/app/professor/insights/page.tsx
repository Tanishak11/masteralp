import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Users,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  BookOpen,
  RefreshCcw,
  Target,
} from "lucide-react";
import { InsightsCharts } from "@/components/features/insights/insights-charts";

export default async function InsightsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const courses = await db.course.findMany({
    where: { professorId: session.user.id },
    select: { id: true, title: true, code: true },
  });

  const courseIds = courses.map((c) => c.id);

  const [
    totalStudents,
    totalAssessments,
    ,
    allAttempts,
    retakeVersions,
  ] = await Promise.all([
    db.enrollment.count({
      where: { courseId: { in: courseIds } },
    }),
    db.assessment.count({
      where: { courseId: { in: courseIds } },
    }),
    db.assessmentAttempt.count({
      where: {
        assessment: { courseId: { in: courseIds } },
        status: "GRADED",
      },
    }),
    db.assessmentAttempt.findMany({
      where: {
        assessment: { courseId: { in: courseIds } },
        status: "GRADED",
      },
      include: {
        assessment: { select: { title: true, courseId: true } },
        student: { select: { id: true, name: true } },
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
    db.retakeVersion.count({
      where: {
        assessment: { courseId: { in: courseIds } },
      },
    }),
  ]);

  const avgScore =
    allAttempts.length > 0
      ? Math.round(
          allAttempts.reduce((sum, a) => sum + (a.percentage || 0), 0) /
            allAttempts.length
        )
      : null;

  // Score distribution
  const distribution = { "0-49": 0, "50-59": 0, "60-69": 0, "70-79": 0, "80-89": 0, "90-100": 0 };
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

  // Topic performance across all courses
  const topicPerf = new Map<string, { name: string; correct: number; total: number }>();
  for (const attempt of allAttempts) {
    for (const response of attempt.responses) {
      for (const { topic } of response.question.topics) {
        const existing = topicPerf.get(topic.id) || { name: topic.name, correct: 0, total: 0 };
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

  // Per-assessment performance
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
    name: a.title.length > 25 ? a.title.slice(0, 25) + "..." : a.title,
    average: Math.round(a.scores.reduce((s, v) => s + v, 0) / a.scores.length),
    submissions: a.scores.length,
  }));

  // At-risk students across all courses
  const studentPerf = new Map<string, { name: string; totalScore: number; count: number }>();
  for (const a of allAttempts) {
    const existing = studentPerf.get(a.student.id) || {
      name: a.student.name,
      totalScore: 0,
      count: 0,
    };
    existing.totalScore += a.percentage || 0;
    existing.count++;
    studentPerf.set(a.student.id, existing);
  }

  const atRiskStudents = Array.from(studentPerf.values())
    .map((s) => ({ ...s, avg: Math.round(s.totalScore / s.count) }))
    .filter((s) => s.avg < 60)
    .sort((a, b) => a.avg - b.avg);

  const confidenceSignals = { mastery: 0, unstable: 0, misconception: 0, knowledgeGap: 0 };
  for (const attempt of allAttempts) {
    for (const response of attempt.responses) {
      const isHighConf = response.confidence === "HIGH" || response.confidence === "VERY_HIGH";
      if (response.isCorrect && isHighConf) confidenceSignals.mastery++;
      else if (response.isCorrect && !isHighConf) confidenceSignals.unstable++;
      else if (!response.isCorrect && isHighConf) confidenceSignals.misconception++;
      else confidenceSignals.knowledgeGap++;
    }
  }
  const totalSignals = confidenceSignals.mastery + confidenceSignals.unstable + confidenceSignals.misconception + confidenceSignals.knowledgeGap;

  return (
    <>
      <PageHeader
        title="Insights"
        description="Cross-course performance analytics and learning patterns."
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        {[
          { label: "Courses", value: courses.length, icon: BookOpen },
          { label: "Students", value: totalStudents, icon: Users },
          { label: "Assessments", value: totalAssessments, icon: Target },
          { label: "Avg. Score", value: avgScore != null ? `${avgScore}%` : "—", icon: TrendingUp },
          { label: "Retakes", value: retakeVersions, icon: RefreshCcw },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">{stat.label}</p>
                  <p className="text-2xl font-semibold mt-1">{stat.value}</p>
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <TrendingDown className="h-4 w-4" />
              Weakest Topics Across Courses
            </CardTitle>
          </CardHeader>
          <CardContent>
            {topicData.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">
                No topic data yet.
              </p>
            ) : (
              <div className="space-y-4">
                {topicData.slice(0, 8).map((topic) => (
                  <div key={topic.name}>
                    <div className="flex items-center justify-between text-sm mb-1.5">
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
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              At-Risk Students
            </CardTitle>
          </CardHeader>
          <CardContent>
            {atRiskStudents.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">
                No students flagged as at-risk. Great job!
              </p>
            ) : (
              <div className="space-y-3">
                {atRiskStudents.map((student) => (
                  <div
                    key={student.name}
                    className="flex items-center justify-between py-2 border-b last:border-0"
                  >
                    <div>
                      <p className="text-sm font-medium">{student.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {student.count} assessment{student.count !== 1 ? "s" : ""} completed
                      </p>
                    </div>
                    <Badge variant="destructive">{student.avg}% avg</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Confidence signals */}
      {totalSignals > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <Target className="h-4 w-4" />
              Confidence Signal Breakdown (all courses)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {([
                { label: "Confident + Correct", value: confidenceSignals.mastery, color: "text-green-600" },
                { label: "Correct + Unsure", value: confidenceSignals.unstable, color: "text-yellow-600" },
                { label: "Confident + Wrong", value: confidenceSignals.misconception, color: "text-red-600" },
                { label: "Unsure + Wrong", value: confidenceSignals.knowledgeGap, color: "text-zinc-500" },
              ] as const).map((item) => (
                <div key={item.label} className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">{item.label}</span>
                    <span className={`font-semibold ${item.color}`}>
                      {Math.round((item.value / totalSignals) * 100)}%
                    </span>
                  </div>
                  <Progress
                    value={(item.value / totalSignals) * 100}
                    className="h-2"
                  />
                  <p className="text-xs text-muted-foreground">{item.value} responses</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}
