import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BookOpen, ArrowRight, BarChart3 } from "lucide-react";

export default async function StudentCoursesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const [enrollments, gradedAttempts] = await Promise.all([
    db.enrollment.findMany({
      where: { studentId: session.user.id },
      include: {
        course: {
          include: {
            professor: { select: { name: true } },
            assessments: {
              where: { status: "PUBLISHED" },
              select: { id: true },
            },
          },
        },
      },
      orderBy: { enrolledAt: "desc" },
    }),
    db.assessmentAttempt.findMany({
      where: {
        studentId: session.user.id,
        status: "GRADED",
        percentage: { not: null },
      },
      select: {
        percentage: true,
        assessment: { select: { courseId: true } },
      },
    }),
  ]);

  const avgByCourse = new Map<string, { sum: number; n: number }>();
  for (const row of gradedAttempts) {
    const cid = row.assessment.courseId;
    const cur = avgByCourse.get(cid) ?? { sum: 0, n: 0 };
    cur.sum += row.percentage ?? 0;
    cur.n += 1;
    avgByCourse.set(cid, cur);
  }

  return (
    <>
      <PageHeader
        title="My courses"
        description="Enrollments, workload, and how you are performing in each class."
      />

      {enrollments.length === 0 ? (
        <Card className="border-zinc-200/80 shadow-sm">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100">
              <BookOpen className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">No enrollments yet</h3>
            <p className="max-w-sm text-center text-sm text-muted-foreground">
              When your instructor enrolls you in a course, it will appear here
              with assessment counts and your average score.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {enrollments.map((e) => {
            const nAssess = e.course.assessments.length;
            const agg = avgByCourse.get(e.course.id);
            const avg =
              agg && agg.n > 0 ? Math.round(agg.sum / agg.n) : null;

            return (
              <Link key={e.id} href={`/student/courses/${e.course.id}`}>
                <Card className="group h-full border-zinc-200/80 shadow-sm transition-all hover:border-zinc-300 hover:shadow-md">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <Badge variant="secondary" className="text-xs font-normal">
                        {e.course.term}
                      </Badge>
                      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    </div>
                    <CardTitle className="text-lg font-semibold leading-snug transition-colors group-hover:text-primary">
                      {e.course.title}
                    </CardTitle>
                    <p className="text-sm font-medium text-muted-foreground">
                      {e.course.code}
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-4 pt-0">
                    <p className="text-sm text-muted-foreground">
                      <span className="text-foreground">Instructor:</span>{" "}
                      {e.course.professor.name}
                    </p>
                    <div className="flex flex-wrap gap-3 text-sm">
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-zinc-50 px-2.5 py-1 text-muted-foreground">
                        <BarChart3 className="h-3.5 w-3.5" />
                        {nAssess} assessment{nAssess === 1 ? "" : "s"}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-zinc-50 px-2.5 py-1 tabular-nums text-muted-foreground">
                        Avg. score:{" "}
                        <span className="font-medium text-foreground">
                          {avg != null ? `${avg}%` : "—"}
                        </span>
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
