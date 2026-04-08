import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ClipboardList, ArrowRight, CalendarClock } from "lucide-react";
import { EmptyState } from "@/components/layout/empty-state";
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
): "secondary" | "outline" | "default" {
  if (s === "completed") return "secondary";
  if (s === "in_progress") return "default";
  return "outline";
}

function statusLabel(s: RowStatus) {
  if (s === "completed") return "Completed";
  if (s === "in_progress") return "In progress";
  return "Not started";
}

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
] as const;

export default async function StudentAssessmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const sp = await searchParams;
  const statusFilter = typeof sp.status === "string" ? sp.status : "all";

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
      orderBy: [
        { closesAt: "asc" },
        { publishedAt: "desc" },
        { title: "asc" },
      ],
    }),
    db.assessmentAttempt.findMany({
      where: { studentId: session.user.id },
      select: {
        assessmentId: true,
        status: true,
        percentage: true,
        id: true,
      },
    }),
  ]);

  const byAssessment = new Map<string, typeof attempts>();
  for (const a of attempts) {
    const list = byAssessment.get(a.assessmentId) ?? [];
    list.push(a);
    byAssessment.set(a.assessmentId, list);
  }

  const rows = assessments.map((a) => {
    const mine = byAssessment.get(a.id) ?? [];
    return { assessment: a, mine, rowStatus: resolveStatus(mine) };
  });

  const filtered =
    statusFilter === "all"
      ? rows
      : rows.filter((r) => r.rowStatus === statusFilter);

  const counts = {
    all: rows.length,
    not_started: rows.filter((r) => r.rowStatus === "not_started").length,
    in_progress: rows.filter((r) => r.rowStatus === "in_progress").length,
    completed: rows.filter((r) => r.rowStatus === "completed").length,
  };

  return (
    <>
      <PageHeader
        title="Assessments"
        description="Everything published in your enrolled courses, with due dates and your status."
      />

      {rows.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-6">
          {STATUS_FILTERS.map((f) => (
            <Link
              key={f.value}
              href={
                f.value === "all"
                  ? "/student/assessments"
                  : `/student/assessments?status=${f.value}`
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                statusFilter === f.value
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {f.label}
              <span
                className={`text-xs tabular-nums ${
                  statusFilter === f.value
                    ? "text-primary-foreground/70"
                    : "text-muted-foreground/60"
                }`}
              >
                {counts[f.value]}
              </span>
            </Link>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <Card className="border-border/80 shadow-sm">
          <CardContent>
            <EmptyState
              icon={ClipboardList}
              title={
                statusFilter !== "all"
                  ? `No ${statusFilter.replace("_", " ")} assessments`
                  : "No published assessments"
              }
              description={
                statusFilter !== "all"
                  ? "Try a different filter above."
                  : "Your instructors will publish quizzes and exams here when they are ready."
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filtered.map(({ assessment: a, mine, rowStatus }) => {
            const lastGraded = mine.find((x) => x.status === "GRADED");

            return (
              <Link key={a.id} href={`/student/assessments/${a.id}`}>
                <Card className="group border-border/80 shadow-sm transition-all hover:border-border hover:shadow-md">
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
                    <Badge
                      variant="outline"
                      className="font-normal capitalize"
                    >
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
