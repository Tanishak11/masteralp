import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Users, BookOpen, Calendar } from "lucide-react";

type CourseSummary = { id: string; title: string; code: string };

type EnrollmentRow = {
  course: CourseSummary;
  enrolledAt: Date;
  avgScore: number | null;
};

function average(nums: number[]) {
  if (nums.length === 0) return null;
  return Math.round(nums.reduce((s, n) => s + n, 0) / nums.length);
}

function scoreBadgeVariant(
  score: number | null
): "secondary" | "outline" | "default" | "destructive" {
  if (score == null) return "outline";
  if (score < 60) return "destructive";
  if (score < 80) return "secondary";
  return "default";
}

export default async function AllStudentsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const enrollments = await db.enrollment.findMany({
    where: { course: { professorId: session.user.id } },
    include: {
      student: { select: { id: true, name: true, email: true } },
      course: { select: { id: true, title: true, code: true } },
    },
    orderBy: { enrolledAt: "desc" },
  });

  const courseIds = [...new Set(enrollments.map((e) => e.courseId))];

  const attempts =
    courseIds.length === 0
      ? []
      : await db.assessmentAttempt.findMany({
          where: {
            status: "GRADED",
            assessment: { courseId: { in: courseIds } },
          },
          select: {
            studentId: true,
            percentage: true,
            assessment: { select: { courseId: true } },
          },
        });

  const key = (studentId: string, cId: string) => `${studentId}:${cId}`;
  const scoresByStudentCourse = new Map<string, number[]>();
  for (const a of attempts) {
    const k = key(a.studentId, a.assessment.courseId);
    const list = scoresByStudentCourse.get(k) ?? [];
    list.push(a.percentage ?? 0);
    scoresByStudentCourse.set(k, list);
  }

  const byStudent = new Map<
    string,
    {
      student: { id: string; name: string; email: string };
      rows: EnrollmentRow[];
    }
  >();

  for (const e of enrollments) {
    const existing = byStudent.get(e.studentId);
    const avgScore = average(
      scoresByStudentCourse.get(key(e.studentId, e.courseId)) ?? []
    );
    const row: EnrollmentRow = {
      course: e.course,
      enrolledAt: e.enrolledAt,
      avgScore,
    };
    if (!existing) {
      byStudent.set(e.studentId, { student: e.student, rows: [row] });
    } else {
      const dup = existing.rows.some((r) => r.course.id === e.course.id);
      if (!dup) existing.rows.push(row);
    }
  }

  const rows = Array.from(byStudent.values())
    .map((entry) => {
      const allPercents = attempts
        .filter((a) => a.studentId === entry.student.id)
        .map((a) => a.percentage ?? 0);
      return {
        ...entry,
        rows: [...entry.rows].sort(
          (a, b) => b.enrolledAt.getTime() - a.enrolledAt.getTime()
        ),
        overallAvg: average(allPercents),
      };
    })
    .sort((a, b) => a.student.name.localeCompare(b.student.name));

  return (
    <>
      <PageHeader
        title="All Students"
        description="Cross-course roster with enrollments and performance at a glance."
      />

      {rows.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
              <Users className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">No students yet</h3>
            <p className="max-w-sm text-center text-sm text-muted-foreground">
              When learners enroll in your courses, they will appear here with
              enrollment dates and scores.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {rows.map(({ student, rows: courseRows, overallAvg }) => (
            <Card key={student.id} className="overflow-hidden border-border/80 shadow-sm">
              <CardHeader className="border-b border-border/60 bg-muted/30 pb-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <CardTitle className="text-base font-semibold">
                      {student.name}
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">{student.email}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="text-xs font-normal">
                      {courseRows.length} course{courseRows.length !== 1 ? "s" : ""}
                    </Badge>
                    {overallAvg != null ? (
                      <Badge
                        variant={scoreBadgeVariant(overallAvg)}
                        className="text-xs"
                      >
                        Overall avg {overallAvg}%
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs font-normal">
                        No graded work yet
                      </Badge>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-4">
                <div className="space-y-3">
                  {courseRows.map((r) => (
                    <div
                      key={r.course.id}
                      className="flex flex-col gap-3 rounded-lg border border-border/60 bg-background/50 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/8 text-primary">
                          <BookOpen className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/professor/courses/${r.course.id}`}
                            className="font-medium text-foreground hover:underline"
                          >
                            {r.course.code}
                          </Link>
                          <p className="truncate text-sm text-muted-foreground">
                            {r.course.title}
                          </p>
                          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Calendar className="h-3.5 w-3.5" />
                            Enrolled {format(r.enrolledAt, "MMM d, yyyy")}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center sm:pl-4">
                        {r.avgScore != null ? (
                          <Badge variant={scoreBadgeVariant(r.avgScore)}>
                            Avg {r.avgScore}%
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="font-normal">
                            No scores
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
