import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RefreshCcw, Scale, ArrowRight } from "lucide-react";
import { StartRetakeButton } from "./start-retake-button";
import type { RetakeApprovalStatus } from "@/generated/prisma/client";

function approvalLabel(status: RetakeApprovalStatus) {
  switch (status) {
    case "PENDING_REVIEW":
      return "Pending approval";
    case "REJECTED":
      return "Rejected";
    case "APPROVED":
      return "Approved";
    case "AUTO_APPROVED":
      return "Approved";
    default:
      return status;
  }
}

function approvalBadgeVariant(
  status: RetakeApprovalStatus
): "default" | "secondary" | "destructive" | "outline" {
  if (status === "PENDING_REVIEW") return "outline";
  if (status === "REJECTED") return "destructive";
  return "secondary";
}

export default async function StudentRetakesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const [retakeVersions, retakeAttempts, gradeRecoveries] = await Promise.all([
    db.retakeVersion.findMany({
      where: {
        sourceAttempt: { studentId: session.user.id },
      },
      include: {
        assessment: {
          select: {
            id: true,
            title: true,
            course: { select: { title: true, code: true } },
          },
        },
        sourceAttempt: { select: { id: true, percentage: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.assessmentAttempt.findMany({
      where: {
        studentId: session.user.id,
        attemptType: "RETAKE",
      },
      select: {
        id: true,
        assessmentId: true,
        parentAttemptId: true,
        status: true,
        percentage: true,
      },
    }),
    db.gradeRecoveryRecord.findMany({
      where: { studentId: session.user.id },
      include: {
        attempt: {
          include: {
            assessment: {
              select: {
                title: true,
                course: { select: { title: true, code: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const retakeBySource = new Map(
    retakeAttempts.map((a) => [a.parentAttemptId, a])
  );

  const isReleased = (rv: (typeof retakeVersions)[0]) =>
    rv.releasedAt != null &&
    (rv.approvalStatus === "APPROVED" ||
      rv.approvalStatus === "AUTO_APPROVED");

  const empty =
    retakeVersions.length === 0 && gradeRecoveries.length === 0;

  return (
    <>
      <PageHeader
        title="Retakes"
        description="Follow retake approvals, start approved attempts, and review grade recovery when it applies."
      />

      {empty ? (
        <Card className="border-zinc-200/80 shadow-sm">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
              <RefreshCcw className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">No retakes yet</h3>
            <p className="max-w-sm text-center text-sm text-muted-foreground">
              After you complete an assessment, your instructor may enable
              retakes. Request a retake from your results or study plan when
              available.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-10">
          {retakeVersions.length > 0 ? (
            <section>
              <h2 className="mb-4 text-sm font-medium uppercase tracking-wide text-muted-foreground">
                Retake versions
              </h2>
              <ul className="space-y-3">
                {retakeVersions.map((rv) => {
                  const child = retakeBySource.get(rv.sourceAttemptId);
                  const released = isReleased(rv);
                  const completed =
                    child?.status === "GRADED" || child?.status === "REVIEWED";
                  const inProgress = child?.status === "IN_PROGRESS";
                  const submitted = child?.status === "SUBMITTED";

                  let progressLabel: string | null = null;
                  if (rv.approvalStatus === "REJECTED") {
                    progressLabel = "Not available";
                  } else if (completed) {
                    progressLabel = "Completed";
                  } else if (submitted) {
                    progressLabel = "Submitted — awaiting grade";
                  } else if (inProgress) {
                    progressLabel = "Started";
                  } else if (released) {
                    progressLabel = "Ready to start";
                  } else if (rv.approvalStatus === "PENDING_REVIEW") {
                    progressLabel = "Awaiting instructor";
                  } else {
                    progressLabel = "Awaiting release";
                  }

                  return (
                    <li key={rv.id}>
                      <Card className="border-zinc-200/80 shadow-sm">
                        <CardHeader className="pb-2">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                              <CardTitle className="text-base font-semibold">
                                {rv.assessment.title}
                              </CardTitle>
                              <p className="mt-1 text-sm text-muted-foreground">
                                {rv.assessment.course.code} ·{" "}
                                {rv.assessment.course.title}
                              </p>
                              {rv.sourceAttempt.percentage != null ? (
                                <p className="mt-2 text-xs text-muted-foreground">
                                  Original attempt:{" "}
                                  <span className="font-medium text-foreground">
                                    {Math.round(rv.sourceAttempt.percentage)}%
                                  </span>
                                </p>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge
                                variant={approvalBadgeVariant(
                                  rv.approvalStatus
                                )}
                                className="font-normal"
                              >
                                {approvalLabel(rv.approvalStatus)}
                              </Badge>
                              <Badge variant="outline" className="font-normal">
                                {progressLabel}
                              </Badge>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="flex flex-wrap items-center gap-2 pt-0">
                          {inProgress && child ? (
                            <Button size="sm" variant="default" asChild>
                              <Link
                                href={`/student/assessments/${rv.assessment.id}/take/${child.id}`}
                              >
                                Continue retake
                                <ArrowRight className="h-4 w-4" />
                              </Link>
                            </Button>
                          ) : null}
                          {completed && child ? (
                            <Button size="sm" variant="outline" asChild>
                              <Link
                                href={`/student/assessments/${rv.assessment.id}/results/${child.id}`}
                              >
                                View results
                              </Link>
                            </Button>
                          ) : null}
                          {released &&
                          !inProgress &&
                          !completed &&
                          !submitted ? (
                            <StartRetakeButton
                              retakeId={rv.id}
                              assessmentId={rv.assessment.id}
                            />
                          ) : null}
                        </CardContent>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {gradeRecoveries.length > 0 ? (
            <section>
              <h2 className="mb-4 flex items-center gap-2 text-sm font-medium uppercase tracking-wide text-muted-foreground">
                <Scale className="h-4 w-4" />
                Grade recovery
              </h2>
              <ul className="space-y-3">
                {gradeRecoveries.map((gr) => (
                  <li key={gr.id}>
                    <Card className="border-zinc-200/80 shadow-sm">
                      <CardContent className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="font-medium">
                            {gr.attempt.assessment.title}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {gr.attempt.assessment.course.code} ·{" "}
                            {gr.attempt.assessment.course.title}
                          </p>
                          <p className="mt-2 text-xs text-muted-foreground">
                            Model:{" "}
                            <span className="text-foreground">
                              {gr.recoveryModel
                                .toLowerCase()
                                .replace(/_/g, " ")}
                            </span>
                            {" · "}
                            {new Date(gr.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <div className="grid shrink-0 grid-cols-2 gap-x-6 gap-y-1 text-sm sm:text-right">
                          <div>
                            <p className="text-xs text-muted-foreground">
                              Final score
                            </p>
                            <p className="font-semibold tabular-nums">
                              {gr.finalScore.toFixed(1)} pts
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">
                              Recovered
                            </p>
                            <p className="font-medium tabular-nums text-emerald-600">
                              +{gr.recoveredPoints.toFixed(1)}
                            </p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </>
  );
}
