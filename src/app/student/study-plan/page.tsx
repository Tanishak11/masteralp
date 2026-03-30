import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BookMarked, ArrowRight } from "lucide-react";

export default async function StudentStudyPlanPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const plans = await db.remediationPlan.findMany({
    where: { studentId: session.user.id },
    include: {
      attempt: {
        include: {
          assessment: {
            select: {
              id: true,
              title: true,
              type: true,
              course: { select: { title: true, code: true } },
            },
          },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <>
      <PageHeader
        title="Study Plan"
        description="Personalized practice based on your results."
      />

      {plans.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100">
              <BookMarked className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">No study plans yet</h3>
            <p className="max-w-sm text-center text-sm text-muted-foreground">
              After you complete an assessment, your remediation plan and recommended materials will
              show up here with a link to the full study guide.
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {plans.map((plan) => {
            const assessment = plan.attempt.assessment;
            const href = `/student/assessments/${assessment.id}/study-plan/${plan.attempt.id}`;
            const score =
              plan.attempt.percentage != null
                ? `${Math.round(plan.attempt.percentage)}%`
                : plan.attempt.totalScore != null && plan.attempt.maxPossible != null
                  ? `${plan.attempt.totalScore}/${plan.attempt.maxPossible} pts`
                  : null;

            return (
              <li key={plan.id}>
                <Link href={href}>
                  <Card className="transition-colors hover:bg-muted/40">
                    <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs font-medium text-muted-foreground">
                          {assessment.course.code} · {assessment.course.title}
                        </p>
                        <p className="font-medium leading-snug">{assessment.title}</p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Badge variant="outline" className="text-xs font-normal capitalize">
                            {assessment.type.toLowerCase()}
                          </Badge>
                          {score && (
                            <Badge variant="secondary" className="text-xs font-normal">
                              Score: {score}
                            </Badge>
                          )}
                          <Badge variant="secondary" className="text-xs font-normal">
                            {plan.status === "COMPLETED"
                              ? "Completed"
                              : plan.status === "IN_PROGRESS"
                                ? "In progress"
                                : "Not started"}
                          </Badge>
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary">
                        Open study plan
                        <ArrowRight className="h-4 w-4" />
                      </span>
                    </CardContent>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
