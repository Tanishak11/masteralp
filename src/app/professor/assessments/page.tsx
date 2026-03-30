import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ClipboardList, ArrowRight } from "lucide-react";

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

export default async function AllAssessmentsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const assessments = await db.assessment.findMany({
    where: { course: { professorId: session.user.id } },
    include: {
      course: { select: { id: true, title: true, code: true } },
      _count: { select: { questions: true, attempts: true } },
    },
    orderBy: [{ updatedAt: "desc" }],
  });

  return (
    <>
      <PageHeader
        title="All Assessments"
        description="Every assessment across your courses with volume and status."
      />

      {assessments.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
              <ClipboardList className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">No assessments yet</h3>
            <p className="max-w-sm text-center text-sm text-muted-foreground">
              Create assessments from a course to see them listed here with
              question and attempt counts.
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
                    <Badge variant="secondary" className="text-xs capitalize">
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
