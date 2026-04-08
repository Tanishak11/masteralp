import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { EmptyState } from "@/components/layout/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MasteryCard } from "@/components/features/mastery/mastery-card";
import { PerformanceTrend } from "@/components/features/analytics/performance-trend";
import { BarChart3, Target, ArrowRight, Flame, GraduationCap } from "lucide-react";
import Link from "next/link";

export default async function StudentProgressPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const enrollments = await db.enrollment.findMany({
    where: { studentId: session.user.id },
    include: { course: { select: { id: true, title: true, code: true } } },
  });

  const courseIds = enrollments.map((e) => e.course.id);

  const [conceptMastery, topicMastery, streaks, allAttempts] = await Promise.all([
    db.conceptMastery.findMany({
      where: { studentId: session.user.id, courseId: { in: courseIds } },
      include: {
        concept: { select: { name: true, sortOrder: true } },
        course: { select: { id: true, title: true, code: true } },
      },
      orderBy: { score: "asc" },
    }),
    db.topicMastery.findMany({
      where: { studentId: session.user.id, courseId: { in: courseIds } },
      include: {
        topic: { select: { name: true, sortOrder: true } },
        course: { select: { id: true, title: true, code: true } },
      },
      orderBy: { score: "asc" },
    }),
    db.studentStreak.findMany({
      where: { studentId: session.user.id, courseId: { in: courseIds } },
      include: { course: { select: { code: true } } },
    }),
    db.assessmentAttempt.findMany({
      where: {
        studentId: session.user.id,
        status: "GRADED",
        assessment: { courseId: { in: courseIds } },
      },
      select: {
        percentage: true,
        submittedAt: true,
        assessment: { select: { title: true } },
      },
      orderBy: { submittedAt: "asc" },
    }),
  ]);

  const bestStreak = streaks.reduce(
    (best, s) => (s.currentStreak > best ? s.currentStreak : best),
    0
  );

  const trendData = allAttempts.map((a) => ({
    label:
      a.assessment.title.length > 12
        ? a.assessment.title.slice(0, 9) + "..."
        : a.assessment.title,
    score: Math.round(a.percentage ?? 0),
  }));

  const misconceptions = conceptMastery.filter((m) => m.hasMisconceptions);
  const unstable = conceptMastery.filter((m) => m.isUnstable && !m.hasMisconceptions);
  const mastered = conceptMastery.filter((m) => m.level === "MASTERED");

  const conceptsByCourse = new Map<string, typeof conceptMastery>();
  for (const m of conceptMastery) {
    const key = m.courseId;
    if (!conceptsByCourse.has(key)) conceptsByCourse.set(key, []);
    conceptsByCourse.get(key)!.push(m);
  }

  const topicsByCourse = new Map<string, typeof topicMastery>();
  for (const m of topicMastery) {
    const key = m.courseId;
    if (!topicsByCourse.has(key)) topicsByCourse.set(key, []);
    topicsByCourse.get(key)!.push(m);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mastery Progress"
        description="See where you stand across all your courses."
      >
        <Link
          href="/student/study-plan/progress"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          View in Study Plan
          <ArrowRight className="h-4 w-4" />
        </Link>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Misconceptions" value={misconceptions.length} icon={Target} />
        <StatCard label="Unstable" value={unstable.length} icon={BarChart3} />
        <StatCard label="Mastered" value={mastered.length} icon={Target} />
        <StatCard label="Best streak" value={`${bestStreak}d`} icon={Flame} />
      </div>

      {trendData.length >= 2 && (
        <PerformanceTrend data={trendData} title="Overall score trend" />
      )}

      {enrollments.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="No mastery data yet"
          description="Enroll in a course and complete assessments to see your mastery progress."
          bordered
          compact
        />
      ) : (
        <div className="space-y-6">
          {enrollments.map((enrollment) => {
            const courseConcepts = conceptsByCourse.get(enrollment.course.id) ?? [];
            const courseTopics = topicsByCourse.get(enrollment.course.id) ?? [];
            const hasData = courseConcepts.length > 0 || courseTopics.length > 0;

            return (
              <Card key={enrollment.course.id}>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <CardTitle className="font-medium">
                      {enrollment.course.code} &middot; {enrollment.course.title}
                    </CardTitle>
                    {courseConcepts.some((c) => c.hasMisconceptions) && (
                      <Badge variant="destructive" className="text-xs">
                        Has misconceptions
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  {!hasData ? (
                    <p className="text-sm text-muted-foreground">
                      No mastery data yet. Complete an assessment in this course to start tracking.
                    </p>
                  ) : (
                    <div className="space-y-6">
                      {courseConcepts.length > 0 && (
                        <div>
                          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Concepts
                          </h4>
                          <div className="space-y-3">
                            {courseConcepts.map((m) => (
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
                        </div>
                      )}
                      {courseTopics.length > 0 && (
                        <div>
                          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Topics
                          </h4>
                          <div className="space-y-3">
                            {courseTopics.map((m) => (
                              <MasteryCard
                                key={m.id}
                                name={m.topic.name}
                                score={m.score}
                                level={m.level}
                                hasMisconceptions={m.hasMisconceptions}
                                isUnstable={m.isUnstable}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
