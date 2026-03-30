import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";

export default async function StudentDashboard() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const [
    enrollments,
    recentAttempts,
    gradedAggregate,
    gradedCount,
    activeStudyPlans,
    upcomingAssessments,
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
    db.remediationPlan.count({
      where: {
        studentId: session.user.id,
        status: "IN_PROGRESS",
      },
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
  ]);

  const avgScore =
    gradedAggregate._avg.percentage != null
      ? Math.round(gradedAggregate._avg.percentage)
      : null;

  return (
    <>
      <PageHeader
        title={`Welcome, ${session.user.name?.split(" ")[0] ?? "Student"}`}
        description="Track your progress, scores, and what to do next."
      />

      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-zinc-200/80 shadow-sm">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Courses enrolled</p>
                <p className="mt-1 text-3xl font-semibold tracking-tight">
                  {enrollments.length}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-100">
                <BookOpen className="h-5 w-5 text-zinc-500" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-zinc-200/80 shadow-sm">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">
                  Assessments completed
                </p>
                <p className="mt-1 text-3xl font-semibold tracking-tight">
                  {gradedCount}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-100">
                <ClipboardCheck className="h-5 w-5 text-zinc-500" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-zinc-200/80 shadow-sm">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Average score</p>
                <p className="mt-1 text-3xl font-semibold tracking-tight">
                  {avgScore != null ? `${avgScore}%` : "—"}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-100">
                <TrendingUp className="h-5 w-5 text-zinc-500" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-zinc-200/80 shadow-sm">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">
                  Active study plans
                </p>
                <p className="mt-1 text-3xl font-semibold tracking-tight">
                  {activeStudyPlans}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-100">
                <LayoutDashboard className="h-5 w-5 text-zinc-500" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="border-zinc-200/80 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium">
              Recent assessment results
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Latest graded work with links to full results.
            </p>
          </CardHeader>
          <CardContent>
            {recentAttempts.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-10 text-center">
                <GraduationCap className="mb-3 h-8 w-8 text-zinc-300" />
                <p className="text-sm font-medium text-zinc-700">No results yet</p>
                <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                  Finish and submit an assessment to see your score and feedback
                  here.
                </p>
                <Link
                  href="/student/assessments"
                  className="mt-4 text-sm font-medium text-primary hover:underline"
                >
                  Browse assessments
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {recentAttempts.map((attempt) => (
                  <li key={attempt.id}>
                    <Link
                      href={`/student/assessments/${attempt.assessmentId}/results/${attempt.id}`}
                      className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-zinc-50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {attempt.assessment.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {attempt.assessment.course.title}
                          {attempt.submittedAt
                            ? ` · ${new Date(attempt.submittedAt).toLocaleDateString()}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge variant="outline" className="font-normal capitalize">
                          {attempt.assessment.type.toLowerCase()}
                        </Badge>
                        {attempt.percentage != null ? (
                          <span
                            className={`text-sm font-semibold tabular-nums ${
                              attempt.percentage >= 70
                                ? "text-emerald-600"
                                : attempt.percentage >= 50
                                  ? "text-amber-600"
                                  : "text-red-600"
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

        <Card className="border-zinc-200/80 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium">
              Upcoming &amp; available assessments
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Published work you have not received a final grade for yet.
            </p>
          </CardHeader>
          <CardContent>
            {upcomingAssessments.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-10 text-center">
                <ClipboardCheck className="mb-3 h-8 w-8 text-zinc-300" />
                <p className="text-sm font-medium text-zinc-700">
                  You&apos;re all caught up
                </p>
                <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                  No open assessments right now, or everything graded has a score
                  on record.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {upcomingAssessments.map((a) => (
                  <li key={a.id}>
                    <Link
                      href={`/student/assessments/${a.id}`}
                      className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-zinc-50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{a.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {a.course.code} · {a.course.title}
                          {a.closesAt
                            ? ` · Due ${new Date(a.closesAt).toLocaleDateString()}`
                            : ""}
                        </p>
                      </div>
                      <Badge variant="secondary" className="shrink-0 capitalize">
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
    </>
  );
}
