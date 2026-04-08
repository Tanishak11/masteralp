import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Users,
  ClipboardList,
  BookOpen,
  Target,
  AlertTriangle,
  HelpCircle,
  TrendingUp,
} from "lucide-react";
import { DuplicateCourseButton } from "@/components/features/courses/course-actions";
import { AiCourseSummary } from "@/components/features/analytics/ai-course-summary";

export default async function CourseOverviewPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;

  const course = await db.course.findUnique({
    where: { id: courseId },
    include: {
      _count: {
        select: {
          enrollments: true,
          assessments: true,
          topics: true,
          learningObjectives: true,
        },
      },
    },
  });

  if (!course) redirect("/professor/courses");

  const [recentAssessments, conceptMastery, attempts] = await Promise.all([
    db.assessment.findMany({
      where: { courseId },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: {
        _count: { select: { attempts: true, questions: true } },
      },
    }),
    db.conceptMastery.findMany({
      where: { courseId },
      select: {
        hasMisconceptions: true,
        isUnstable: true,
        level: true,
        studentId: true,
        concept: { select: { name: true } },
      },
    }),
    db.assessmentAttempt.findMany({
      where: { assessment: { courseId }, status: "GRADED" },
      select: {
        percentage: true,
        responses: { select: { isCorrect: true, confidence: true } },
      },
    }),
  ]);

  const misconceptionEntries = conceptMastery.filter((m) => m.hasMisconceptions).length;
  const unstableEntries = conceptMastery.filter((m) => m.isUnstable && !m.hasMisconceptions).length;
  const masteredEntries = conceptMastery.filter((m) => m.level === "MASTERED").length;

  const confidenceSignals = { mastery: 0, unstable: 0, misconception: 0, knowledgeGap: 0 };
  for (const attempt of attempts) {
    for (const r of attempt.responses) {
      const isHighConf = r.confidence === "HIGH" || r.confidence === "VERY_HIGH";
      if (r.isCorrect && isHighConf) confidenceSignals.mastery++;
      else if (r.isCorrect && !isHighConf) confidenceSignals.unstable++;
      else if (!r.isCorrect && isHighConf) confidenceSignals.misconception++;
      else confidenceSignals.knowledgeGap++;
    }
  }
  const totalSignals = confidenceSignals.mastery + confidenceSignals.unstable + confidenceSignals.misconception + confidenceSignals.knowledgeGap;

  const avgScore = attempts.length > 0
    ? Math.round(attempts.reduce((s, a) => s + (a.percentage ?? 0), 0) / attempts.length)
    : null;

  const misconceptionConceptNames = [...new Set(
    conceptMastery.filter((m) => m.hasMisconceptions).map((m) => m.concept.name)
  )];

  const studentAvgs = new Map<string, number[]>();
  for (const a of attempts) {
    const responses = a.responses ?? [];
    if (responses.length === 0) continue;
    const key = "student";
    const list = studentAvgs.get(key) ?? [];
    list.push(a.percentage ?? 0);
    studentAvgs.set(key, list);
  }

  const atRiskCount = conceptMastery.filter((m) =>
    m.hasMisconceptions || (m.isUnstable && !m.hasMisconceptions)
  ).length > 0
    ? new Set(
        conceptMastery
          .filter((m) => m.hasMisconceptions)
          .map((m) => m.studentId)
      ).size
    : 0;

  const stats = [
    { label: "Students", value: course._count.enrollments, icon: Users },
    { label: "Assessments", value: course._count.assessments, icon: ClipboardList },
    { label: "Topics", value: course._count.topics, icon: BookOpen },
    { label: "Avg Score", value: avgScore != null ? `${avgScore}%` : "\u2014", icon: TrendingUp },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => (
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

      {/* Mastery + confidence quick view */}
      {(misconceptionEntries > 0 || unstableEntries > 0 || totalSignals > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-medium flex items-center gap-2">
                <Target className="h-4 w-4" />
                Mastery snapshot
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <p className="text-2xl font-semibold text-red-600">{misconceptionEntries}</p>
                  <p className="text-xs text-muted-foreground flex items-center justify-center gap-1">
                    <AlertTriangle className="h-3 w-3" /> Misconceptions
                  </p>
                </div>
                <div>
                  <p className="text-2xl font-semibold text-yellow-600">{unstableEntries}</p>
                  <p className="text-xs text-muted-foreground flex items-center justify-center gap-1">
                    <HelpCircle className="h-3 w-3" /> Unstable
                  </p>
                </div>
                <div>
                  <p className="text-2xl font-semibold text-green-600">{masteredEntries}</p>
                  <p className="text-xs text-muted-foreground">Mastered</p>
                </div>
              </div>
              <div className="mt-4 flex gap-2">
                <Link
                  href={`/professor/courses/${courseId}/mastery`}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  View heatmap →
                </Link>
                <Link
                  href={`/professor/courses/${courseId}/confidence`}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Confidence analytics →
                </Link>
              </div>
            </CardContent>
          </Card>

          {totalSignals > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-medium">
                  Confidence signals
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3">
                  {([
                    { label: "Confident + Correct", value: confidenceSignals.mastery, color: "text-green-600" },
                    { label: "Correct + Unsure", value: confidenceSignals.unstable, color: "text-yellow-600" },
                    { label: "Confident + Wrong", value: confidenceSignals.misconception, color: "text-red-600" },
                    { label: "Unsure + Wrong", value: confidenceSignals.knowledgeGap, color: "text-zinc-500" },
                  ] as const).map((item) => (
                    <div key={item.label} className="text-center rounded-lg border p-3">
                      <p className={`text-lg font-semibold ${item.color}`}>
                        {Math.round((item.value / totalSignals) * 100)}%
                      </p>
                      <p className="text-xs text-muted-foreground">{item.label}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {course._count.enrollments > 0 && (
        <AiCourseSummary
          courseId={courseId}
          courseName={`${course.code ?? ""} ${course.title}`}
          studentCount={course._count.enrollments}
          avgScore={avgScore ?? 0}
          misconceptionConcepts={misconceptionConceptNames}
          weakTopics={[]}
          atRiskStudentCount={atRiskCount}
        />
      )}

      <div className="flex items-center justify-between">
        {course.description && (
          <Card className="flex-1">
            <CardHeader>
              <CardTitle className="text-base font-medium">About</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">{course.description}</p>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="flex gap-2">
        <DuplicateCourseButton courseId={courseId} />
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-medium">Recent assessments</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {recentAssessments.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No assessments created yet.
            </p>
          ) : (
            <div className="space-y-3">
              {recentAssessments.map((assessment) => (
                <div
                  key={assessment.id}
                  className="flex items-center justify-between py-2 border-b last:border-0"
                >
                  <div>
                    <p className="text-sm font-medium">{assessment.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {assessment._count.questions} questions &middot; {assessment._count.attempts} attempts
                    </p>
                  </div>
                  <Badge
                    variant={
                      assessment.status === "PUBLISHED"
                        ? "default"
                        : assessment.status === "DRAFT"
                        ? "secondary"
                        : "outline"
                    }
                  >
                    {assessment.status.toLowerCase()}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
