import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/layout/stat-card";
import { BookOpen, ClipboardList, Users, TrendingUp, AlertTriangle, Sparkles, GraduationCap, BarChart3, FileText, ArrowRight, Plus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { MisconceptionAlertList } from "@/components/features/analytics/misconception-alert";
import { EmptyState } from "@/components/layout/empty-state";

export default async function ProfessorOverviewPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const courses = await db.course.findMany({
    where: { professorId: session.user.id },
    select: { id: true, title: true, code: true },
  });
  const courseIds = courses.map((c) => c.id);

  const [assessmentCount, studentCount, recentAttempts, misconceptions, avgScoreResult, materialCount] =
    await Promise.all([
      db.assessment.count({
        where: { courseId: { in: courseIds } },
      }),
      db.enrollment.count({
        where: { courseId: { in: courseIds } },
      }),
      db.assessmentAttempt.findMany({
        where: {
          assessment: { courseId: { in: courseIds } },
          status: "GRADED",
        },
        include: {
          student: { select: { name: true } },
          assessment: { select: { title: true } },
        },
        orderBy: { submittedAt: "desc" },
        take: 5,
      }),
      db.conceptMastery.findMany({
        where: {
          courseId: { in: courseIds },
          hasMisconceptions: true,
        },
        include: {
          concept: { select: { name: true } },
          student: { select: { id: true, name: true } },
          course: { select: { id: true, title: true } },
        },
      }),
      db.assessmentAttempt.aggregate({
        where: {
          assessment: { courseId: { in: courseIds } },
          status: "GRADED",
          percentage: { not: null },
        },
        _avg: { percentage: true },
      }),
      db.material
        ? db.material.count({ where: { userId: session.user.id } }).catch(() => 0)
        : Promise.resolve(0),
    ]);

  const courseCount = courses.length;
  const avgScore = avgScoreResult._avg.percentage;

  // Onboarding completion — used to surface a "finish setup" banner.
  // Course presence already gates the empty state above, so this banner
  // only fires when the professor has a course but skipped a later step.
  const needsSetup =
    courseCount > 0 &&
    (studentCount === 0 || assessmentCount === 0 || materialCount === 0);
  const setupRemaining = [
    studentCount === 0 && "students",
    materialCount === 0 && "materials",
    assessmentCount === 0 && "an assessment",
  ].filter(Boolean) as string[];

  const alertMap = new Map<
    string,
    {
      conceptName: string;
      courseId: string;
      courseName: string;
      students: { id: string; name: string }[];
    }
  >();
  for (const m of misconceptions) {
    const key = `${m.conceptId}-${m.courseId}`;
    if (!alertMap.has(key)) {
      alertMap.set(key, {
        conceptName: m.concept.name,
        courseId: m.course.id,
        courseName: m.course.title,
        students: [],
      });
    }
    alertMap.get(key)!.students.push({ id: m.student.id, name: m.student.name });
  }
  const misconceptionAlerts = Array.from(alertMap.values())
    .map((a) => ({ ...a, studentCount: a.students.length }))
    .sort((a, b) => b.studentCount - a.studentCount)
    .slice(0, 5);

  const stats = [
    { label: "Courses", value: courseCount, icon: BookOpen, href: "/professor/courses" },
    { label: "Assessments", value: assessmentCount, icon: ClipboardList, href: "/professor/assessments" },
    { label: "Students", value: studentCount, icon: Users, href: "/professor/students" },
    { label: "Avg. Score", value: avgScore != null ? `${Math.round(avgScore)}%` : "—", icon: TrendingUp, href: "/professor/insights" },
  ];

  if (courseCount === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
          <GraduationCap className="h-8 w-8 text-primary" />
        </div>
        <h1 className="text-2xl font-semibold mb-2">
          Welcome to MasterAlp, {session.user.name?.split(" ")[0]}
        </h1>
        <p className="text-muted-foreground max-w-md mb-8 text-sm">
          Create your first course to start building assessments, tracking mastery,
          and helping your students succeed.
        </p>

        <Button asChild size="lg">
          <Link href="/professor/onboarding">
            <ArrowRight className="mr-2 h-4 w-4" />
            Get started
          </Link>
        </Button>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mt-14 max-w-2xl">
          {[
            { icon: ClipboardList, title: "Build assessments", desc: "Create quizzes and exams with confidence-based questions" },
            { icon: Sparkles, title: "AI-powered insights", desc: "Automatic diagnostic profiles, study plans, and practice generation" },
            { icon: BarChart3, title: "Track mastery", desc: "Per-concept mastery modeling with misconception detection" },
          ].map((feature) => (
            <div key={feature.title} className="text-center">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-muted">
                <feature.icon className="h-5 w-5 text-muted-foreground" />
              </div>
              <p className="text-sm font-medium">{feature.title}</p>
              <p className="text-xs text-muted-foreground mt-1">{feature.desc}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${session.user.name ?? "Professor"}`}
        description="Here's what's happening across your courses."
      >
        <Button asChild size="sm">
          <Link href="/professor/courses/new">
            <Plus className="mr-2 h-4 w-4" />
            New Course
          </Link>
        </Button>
      </PageHeader>

      {needsSetup && (
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="flex items-center gap-3 py-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Finish setting up your course</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Still needed: {setupRemaining.join(", ")}.
              </p>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/professor/onboarding">
                Resume setup
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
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
            href={stat.href}
          />
        ))}
      </div>

      {misconceptionAlerts.length > 0 && (
        <Card>
          <div className="h-1 bg-gradient-to-r from-destructive/80 via-destructive/30 to-transparent" />
          <CardHeader>
            <CardTitle className="font-semibold flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-destructive/10">
                <AlertTriangle className="h-4 w-4 text-destructive" />
              </div>
              Attention needed
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Students showing high-confidence incorrect answers &mdash; possible misconceptions
            </p>
          </CardHeader>
          <CardContent>
            <MisconceptionAlertList alerts={misconceptionAlerts} />
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="font-semibold">Recent Submissions</CardTitle>
          </CardHeader>
          <CardContent>
            {recentAttempts.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No submissions yet"
                description="Create an assessment and share it with students to see results here."
                compact
                bordered
              />
            ) : (
              <div className="divide-y divide-border">
                {recentAttempts.map((attempt) => (
                  <div
                    key={attempt.id}
                    className="flex items-center justify-between py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{attempt.student.name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {attempt.assessment.title}
                      </p>
                    </div>
                    <div className="text-right shrink-0 ml-3">
                      <p className={`text-sm font-semibold tabular-nums ${
                        attempt.percentage != null
                          ? attempt.percentage >= 70 ? "text-success" : attempt.percentage >= 50 ? "text-warning" : "text-destructive"
                          : ""
                      }`}>
                        {attempt.percentage != null
                          ? `${Math.round(attempt.percentage)}%`
                          : "\u2014"}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {attempt.submittedAt
                          ? new Date(attempt.submittedAt).toLocaleDateString()
                          : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-semibold">Quick Actions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {[
              { href: "/professor/courses/new", icon: BookOpen, title: "Create a course", desc: "Set up a new course with topics and objectives" },
              { href: "/professor/assessments", icon: ClipboardList, title: "Build an assessment", desc: "Create a quiz or exam with tagged questions" },
              { href: "/professor/insights", icon: BarChart3, title: "View analytics", desc: "Explore performance data and learning gaps" },
              { href: "/professor/materials", icon: FileText, title: materialCount > 0 ? `Manage materials (${materialCount})` : "Upload materials", desc: "Power student study plans with your course content" },
              { href: "/professor/interventions", icon: AlertTriangle, title: "Send interventions", desc: "Reach out to struggling students proactively" },
            ].map((action) => (
              <Link
                key={action.href}
                href={action.href}
                className="flex items-center gap-3 p-3 rounded-lg border border-transparent hover:border-border hover:bg-muted/40 transition-all duration-150 group"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted group-hover:bg-primary/10 transition-colors shrink-0">
                  <action.icon className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{action.title}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {action.desc}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground/50 group-hover:text-primary/60 transition-colors shrink-0" />
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
