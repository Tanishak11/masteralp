import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BookOpen, ClipboardList, Users, TrendingUp } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default async function ProfessorOverviewPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const [courseCount, assessmentCount, studentCount, recentAttempts] =
    await Promise.all([
      db.course.count({ where: { professorId: session.user.id } }),
      db.assessment.count({
        where: { course: { professorId: session.user.id } },
      }),
      db.enrollment.count({
        where: { course: { professorId: session.user.id } },
      }),
      db.assessmentAttempt.findMany({
        where: {
          assessment: { course: { professorId: session.user.id } },
          status: "GRADED",
        },
        include: {
          student: { select: { name: true } },
          assessment: { select: { title: true } },
        },
        orderBy: { submittedAt: "desc" },
        take: 5,
      }),
    ]);

  const stats = [
    { label: "Courses", value: courseCount, icon: BookOpen, href: "/professor/courses" },
    { label: "Assessments", value: assessmentCount, icon: ClipboardList, href: "/professor/assessments" },
    { label: "Students", value: studentCount, icon: Users, href: "/professor/students" },
    { label: "Avg. Score", value: "—", icon: TrendingUp, href: "/professor/insights" },
  ];

  return (
    <>
      <PageHeader
        title={`Welcome back, ${session.user.name?.split(" ")[0]}`}
        description="Here's what's happening across your courses."
      >
        <Button asChild>
          <Link href="/professor/courses/new">New Course</Link>
        </Button>
      </PageHeader>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {stats.map((stat) => (
          <Link key={stat.label} href={stat.href}>
            <Card className="hover:shadow-md transition-shadow cursor-pointer">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{stat.label}</p>
                    <p className="text-3xl font-semibold mt-1">{stat.value}</p>
                  </div>
                  <div className="h-10 w-10 rounded-lg bg-zinc-100 flex items-center justify-center">
                    <stat.icon className="h-5 w-5 text-zinc-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium">Recent Submissions</CardTitle>
          </CardHeader>
          <CardContent>
            {recentAttempts.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground text-sm">
                  No submissions yet. Create an assessment and share it with students.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {recentAttempts.map((attempt) => (
                  <div
                    key={attempt.id}
                    className="flex items-center justify-between py-2 border-b border-border last:border-0"
                  >
                    <div>
                      <p className="text-sm font-medium">{attempt.student.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {attempt.assessment.title}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold">
                        {attempt.percentage != null
                          ? `${Math.round(attempt.percentage)}%`
                          : "—"}
                      </p>
                      <p className="text-xs text-muted-foreground">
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
            <CardTitle className="text-base font-medium">Quick Actions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Link
              href="/professor/courses/new"
              className="flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-zinc-50 transition-colors"
            >
              <BookOpen className="h-4.5 w-4.5 text-zinc-600" />
              <div>
                <p className="text-sm font-medium">Create a course</p>
                <p className="text-xs text-muted-foreground">
                  Set up a new course with topics and objectives
                </p>
              </div>
            </Link>
            <Link
              href="/professor/assessments"
              className="flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-zinc-50 transition-colors"
            >
              <ClipboardList className="h-4.5 w-4.5 text-zinc-600" />
              <div>
                <p className="text-sm font-medium">Build an assessment</p>
                <p className="text-xs text-muted-foreground">
                  Create a quiz or exam with tagged questions
                </p>
              </div>
            </Link>
            <Link
              href="/professor/insights"
              className="flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-zinc-50 transition-colors"
            >
              <TrendingUp className="h-4.5 w-4.5 text-zinc-600" />
              <div>
                <p className="text-sm font-medium">View analytics</p>
                <p className="text-xs text-muted-foreground">
                  Explore performance data and learning gaps
                </p>
              </div>
            </Link>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
