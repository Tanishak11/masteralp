import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ClipboardList, ArrowRight } from "lucide-react";
import type { AssessmentStatus } from "@/generated/prisma/client";

function statusVariant(
  status: string
): "default" | "secondary" | "outline" | "destructive" {
  switch (status) {
    case "PUBLISHED":
      return "default";
    case "DRAFT":
      return "secondary";
    case "CLOSED":
      return "outline";
    case "ARCHIVED":
      return "outline";
    default:
      return "secondary";
  }
}

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "DRAFT", label: "Draft" },
  { value: "PUBLISHED", label: "Published" },
  { value: "CLOSED", label: "Closed" },
  { value: "ARCHIVED", label: "Archived" },
] as const;

export default async function AllAssessmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const sp = await searchParams;
  const statusFilter = typeof sp.status === "string" ? sp.status : "all";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const whereClause = {
    course: { professorId: session.user.id },
    ...(statusFilter !== "all" && { status: statusFilter as AssessmentStatus }),
    ...(q.length >= 2 && {
      title: { contains: q, mode: "insensitive" as const },
    }),
  };

  const assessments = await db.assessment.findMany({
    where: whereClause,
    include: {
      course: { select: { id: true, title: true, code: true } },
      _count: { select: { questions: true, attempts: true } },
    },
    orderBy: [{ updatedAt: "desc" }],
  });

  const totalCount = await db.assessment.count({
    where: { course: { professorId: session.user.id } },
  });

  const statusCounts = await db.assessment.groupBy({
    by: ["status"],
    where: { course: { professorId: session.user.id } },
    _count: { id: true },
  });

  const counts: Record<string, number> = { all: totalCount };
  for (const row of statusCounts) {
    counts[row.status] = row._count.id;
  }

  return (
    <>
      <PageHeader
        title="All Assessments"
        description={`${totalCount} assessment${totalCount !== 1 ? "s" : ""} across your courses.`}
      />

      {totalCount > 0 && (
        <div className="flex flex-wrap gap-2 mb-6">
          {STATUS_FILTERS.map((f) => (
            <Link
              key={f.value}
              href={
                f.value === "all"
                  ? "/professor/assessments"
                  : `/professor/assessments?status=${f.value}`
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
                {counts[f.value] ?? 0}
              </span>
            </Link>
          ))}
        </div>
      )}

      {assessments.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
              <ClipboardList className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">
              {statusFilter !== "all"
                ? `No ${statusFilter.toLowerCase()} assessments`
                : "No assessments yet"}
            </h3>
            <p className="max-w-sm text-center text-sm text-muted-foreground">
              {statusFilter !== "all"
                ? "Try a different filter."
                : "Create assessments from a course to see them listed here."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {assessments.map((a) => (
            <Link
              key={a.id}
              href={`/professor/courses/${a.course.id}/assessments/${a.id}`}
            >
              <Card className="group h-full cursor-pointer border-border/80 shadow-sm transition-all hover:border-border hover:shadow-md">
                <CardContent className="pt-6">
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <Badge
                      variant="secondary"
                      className="text-xs capitalize"
                    >
                      {a.type.toLowerCase().replace("_", " ")}
                    </Badge>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                  </div>
                  <h3 className="mb-1 font-semibold transition-colors group-hover:text-primary">
                    {a.title}
                  </h3>
                  <p className="mb-3 text-sm text-muted-foreground">
                    {a.course.code} · {a.course.title}
                  </p>
                  <div className="mb-3 flex flex-wrap gap-2">
                    <Badge
                      variant={statusVariant(a.status)}
                      className="text-xs capitalize"
                    >
                      {a.status.toLowerCase()}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {a._count.questions}
                    </span>{" "}
                    question{a._count.questions !== 1 ? "s" : ""}
                    <span className="mx-1.5 text-border">·</span>
                    <span className="font-medium text-foreground">
                      {a._count.attempts}
                    </span>{" "}
                    attempt{a._count.attempts !== 1 ? "s" : ""}
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
