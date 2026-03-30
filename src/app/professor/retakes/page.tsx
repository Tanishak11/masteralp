import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Clock, CheckCircle2, RefreshCcw } from "lucide-react";
import { RetakeActions } from "@/components/features/retakes/retake-actions";

type RetakeApprovalStatus =
  | "PENDING_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "AUTO_APPROVED";

function statusBadgeVariant(status: RetakeApprovalStatus) {
  switch (status) {
    case "PENDING_REVIEW":
      return (
        <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Pending review
        </Badge>
      );
    case "APPROVED":
      return (
        <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          Approved
        </Badge>
      );
    case "AUTO_APPROVED":
      return (
        <Badge variant="outline" className="border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
          Auto-approved
        </Badge>
      );
    case "REJECTED":
      return (
        <Badge variant="destructive" className="bg-destructive/10">
          Rejected
        </Badge>
      );
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}

function formatOriginalScore(attempt: {
  percentage: number | null;
  totalScore: number | null;
  maxPossible: number | null;
}) {
  if (attempt.percentage != null) {
    return `${Math.round(attempt.percentage)}%`;
  }
  if (attempt.totalScore != null && attempt.maxPossible != null) {
    return `${attempt.totalScore}/${attempt.maxPossible}`;
  }
  return "—";
}

export default async function ProfessorRetakesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const retakes = await db.retakeVersion.findMany({
    where: {
      assessment: {
        course: { professorId: session.user.id },
      },
    },
    include: {
      assessment: { select: { title: true, course: { select: { title: true, code: true } } } },
      sourceAttempt: {
        include: {
          student: { select: { name: true, email: true } },
        },
      },
      approvedBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const pendingCount = retakes.filter((r) => r.approvalStatus === "PENDING_REVIEW").length;
  const approvedCount = retakes.filter(
    (r) => r.approvalStatus === "APPROVED" || r.approvalStatus === "AUTO_APPROVED"
  ).length;

  return (
    <>
      <PageHeader
        title="Retake Management"
        description="Review retake requests from students in your courses. Approve to release a new attempt or reject with a clear outcome."
      />

      {retakes.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
              <RefreshCcw className="h-6 w-6 text-zinc-400" />
            </div>
            <p className="max-w-md text-center text-sm text-muted-foreground">
              No retake requests yet. Students can request retakes after completing remediation.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Pending review</CardTitle>
                <Clock className="h-4 w-4 text-amber-600" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{pendingCount}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Approved</CardTitle>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{approvedCount}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Total retakes</CardTitle>
                <RefreshCcw className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{retakes.length}</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base font-medium">All retake requests</CardTitle>
            </CardHeader>
            <CardContent className="px-0 sm:px-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Assessment</TableHead>
                    <TableHead>Course</TableHead>
                    <TableHead>Original score</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Requested</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {retakes.map((retake) => {
                    const student = retake.sourceAttempt.student;
                    const course = retake.assessment.course;
                    return (
                      <TableRow key={retake.id}>
                        <TableCell className="whitespace-normal">
                          <div className="font-medium">{student.name}</div>
                          <div className="text-xs text-muted-foreground">{student.email}</div>
                        </TableCell>
                        <TableCell className="whitespace-normal max-w-[200px]">{retake.assessment.title}</TableCell>
                        <TableCell>
                          <span className="font-mono text-xs text-muted-foreground">{course.code}</span>
                          <span className="ml-2">{course.title}</span>
                        </TableCell>
                        <TableCell>{formatOriginalScore(retake.sourceAttempt)}</TableCell>
                        <TableCell>{statusBadgeVariant(retake.approvalStatus)}</TableCell>
                        <TableCell>{new Date(retake.createdAt).toLocaleDateString()}</TableCell>
                        <TableCell className="text-right">
                          {retake.approvalStatus === "PENDING_REVIEW" ? (
                            <RetakeActions retakeId={retake.id} />
                          ) : (
                            <span className="text-sm text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}
