import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ClipboardList, ArrowRight, CalendarClock } from "lucide-react";
import type { AttemptStatus } from "@/generated/prisma/client";

type RowStatus = "not_started" | "in_progress" | "completed";

function resolveStatus(attempts: { status: AttemptStatus }[]): RowStatus {
  if (attempts.some((a) => a.status === "GRADED")) return "completed";
  if (
    attempts.some(
      (a) => a.status === "IN_PROGRESS" || a.status === "SUBMITTED"
    )
  )
    return "in_progress";
  return "not_started";
}

function statusBadgeVariant(
  s: RowStatus
): "secondary" | "outline" {
  if (s === "completed") return "secondary";
  if (s === "in_progress") return "outline";
  return "outline";
}

function statusLabel(s: RowStatus) {
  if (s === "completed") return "Completed";
  if (s === "in_progress") return "In progress";
  return "Not started";
}

export default async function StudentAssessmentsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const [assessments, attempts] = await Promise.all([
    db.assessment.findMany({
      where: {
        status: "PUBLISHED",
        course: {
          enrollments: { some: { studentId: session.user.id } },
        },
      },
      include: {
        course: { select: { title: true, code: true } },
      },
      orderBy: [{ closesAt: "asc" }, { publishedAt: "desc" }, { title: "asc" }],
    }),
    db.assessmentAttempt.findMany({
      where: { studentId: session.user.id },
      select: { assessmentId: true, status: true, percentage: true, id: true },
    }),
  ]);

  const byAssessment = new Map<string, typeof attempts>();
  for (const a of attempts) {
    const list = byAssessment.get(a.assessmentId) ?? [];
    list.push(a);
    byAssessment.set(a.assessmentId, list);
  }

  return (
    <>
      <PageHeader
        title="Assessments"
        description="Everything published in your enrolled courses, with due dates and your status."
      />

      {assessments.length === 0 ? (
        <Card className="border-zinc-200/80 shadow-sm">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100">
              <ClipboardList className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">No published assessments</h3>
            <p className="max-w-sm text-center text-sm text-muted-foreground">
              Your instructors will publish quizzes and exams here when they are
              ready. Check back after you are added to a course.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {assessments.map((a) => {
            const mine = byAssessment.get(a.id) ?? [];
            const rowStatus = resolveStatus(mine);
            const lastGraded = mine.find((x) => x.status === "GRADED");

            return (
              <Link key={a.id} href={`/student/assessments/${a.id}`}>
                <Card className="group border-zinc-200/80 shadow-sm transition-all hover:border-zinc-300 hover:shadow-md">
                  <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-2">
                    <div className="min-w-0 flex-1">
                      <CardTitle className="text-base font-semibold leading-snug transition-colors group-hover:text-primary">
                        {a.title}
                      </CardTitle>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {a.course.code} · {a.course.title}
                      </p>
                    </div>
                    <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-2 pt-0">
                    <Badge variant="outline" className="font-normal capitalize">
                      {a.type.toLowerCase()}
                    </Badge>
                    <Badge
                      variant={statusBadgeVariant(rowStatus)}
                      className="font-normal"
                    >
                      {statusLabel(rowStatus)}
                    </Badge>
                    {a.closesAt ? (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <CalendarClock className="h-3.5 w-3.5" />
                        Due {new Date(a.closesAt).toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        No close date set
                      </span>
                    )}
                    {lastGraded?.percentage != null ? (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        Last score: {Math.round(lastGraded.percentage)}%
                      </span>
                    ) : null}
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
