import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { EmptyState } from "@/components/layout/empty-state";
import {
  Users,
  ClipboardList,
  BookOpen,
  Target,
  AlertTriangle,
  HelpCircle,
  TrendingUp,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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

  // Draft assessments block students from seeing anything — surface them
  // prominently so the professor can't miss them. This is the fix for the
  // "I forgot to publish my assessment" complaint.
  const draftAssessments = recentAssessments.filter(
    (a) => a.status === "DRAFT"
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={course.title}
        description={`${course.code ?? ""} · ${course.term ?? ""}`.trim()}
      >
        <DuplicateCourseButton courseId={courseId} />
      </PageHeader>

      {/* Draft warning banner — impossible to miss */}
      {draftAssessments.length > 0 && (
        <Card className="border-2 border-warning bg-warning/5 dark:border-amber-700 dark:bg-amber-950/30">
          <CardContent className="py-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-warning/15 dark:bg-amber-900/40">
                <EyeOff className="h-5 w-5 text-warning dark:text-amber-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-warning dark:text-amber-300">
                  {draftAssessments.length} unpublished assessment
                  {draftAssessments.length === 1 ? "" : "s"} — students can&rsquo;t see {draftAssessments.length === 1 ? "it" : "them"} yet
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Draft assessments are hidden from student dashboards. Open each
                  one and hit <span className="font-medium">Publish</span> to make
                  it visible.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {draftAssessments.slice(0, 5).map((a) => (
                    <Button
                      key={a.id}
                      size="sm"
                      variant="outline"
                      className="h-8 border-warning/50 text-warning hover:bg-warning/10 dark:border-amber-700 dark:text-amber-300"
                      asChild
                    >
                      <Link
                        href={`/professor/courses/${courseId}/assessments/${a.id}`}
                      >
                        Publish: {a.title.slice(0, 30)}{a.title.length > 30 ? "…" : ""}
                      </Link>
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((stat) => (
          <StatCard
            key={stat.label}
            label={stat.label}
            value={stat.value}
            icon={stat.icon}
          />
        ))}
      </div>

      {/* Mastery + confidence quick view */}
      {(misconceptionEntries > 0 || unstableEntries > 0 || totalSignals > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="font-medium flex items-center gap-2">
                <Target className="h-4 w-4" />
                Mastery snapshot
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <p className="text-2xl font-semibold text-destructive">{misconceptionEntries}</p>
                  <p className="text-xs text-muted-foreground flex items-center justify-center gap-1">
                    <AlertTriangle className="h-3 w-3" /> Misconceptions
                  </p>
                </div>
                <div>
                  <p className="text-2xl font-semibold text-warning">{unstableEntries}</p>
                  <p className="text-xs text-muted-foreground flex items-center justify-center gap-1">
                    <HelpCircle className="h-3 w-3" /> Unstable
                  </p>
                </div>
                <div>
                  <p className="text-2xl font-semibold text-success">{masteredEntries}</p>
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
              <CardHeader>
                <CardTitle className="font-medium">
                  Confidence signals
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3">
                  {([
                    { label: "Confident + Correct", value: confidenceSignals.mastery, color: "text-success" },
                    { label: "Correct + Unsure", value: confidenceSignals.unstable, color: "text-warning" },
                    { label: "Confident + Wrong", value: confidenceSignals.misconception, color: "text-destructive" },
                    { label: "Unsure + Wrong", value: confidenceSignals.knowledgeGap, color: "text-muted-foreground" },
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

      {course.description && (
        <Card>
          <CardHeader>
            <CardTitle className="font-medium">About</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">{course.description}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Recent assessments</CardTitle>
        </CardHeader>
        <CardContent>
          {recentAssessments.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No assessments yet"
              description="Create your first assessment to start collecting submissions."
              action={{ label: "New assessment", href: `/professor/courses/${courseId}/assessments/new` }}
              compact
              bordered
            />
          ) : (
            <ul className="divide-y divide-border">
              {recentAssessments.map((assessment) => {
                const isDraft = assessment.status === "DRAFT";
                return (
                  <li key={assessment.id} className="py-2.5">
                    <Link
                      href={`/professor/courses/${courseId}/assessments/${assessment.id}`}
                      className="flex items-center justify-between gap-3 -mx-2 rounded-md px-2 py-1 hover:bg-muted/40 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium truncate">{assessment.title}</p>
                          {isDraft && (
                            <EyeOff className="h-3.5 w-3.5 text-warning shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {assessment._count.questions} questions &middot; {assessment._count.attempts} attempts
                        </p>
                      </div>
                      {isDraft ? (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full border-2 border-warning/60 bg-warning/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-warning dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                          Draft — hidden
                        </span>
                      ) : assessment.status === "PUBLISHED" ? (
                        <Badge className="shrink-0">Published</Badge>
                      ) : (
                        <Badge variant="outline" className="shrink-0">
                          {assessment.status.toLowerCase()}
                        </Badge>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
