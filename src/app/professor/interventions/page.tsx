import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { InterventionCreateDialog } from "@/components/features/interventions/intervention-create-dialog";
import { BulkInterventionDialog } from "@/components/features/interventions/bulk-intervention-dialog";
import { format } from "date-fns";
import { AlertTriangle, CheckCircle2, Clock, MessageSquare, Send } from "lucide-react";
import { ResolveButton } from "@/components/features/interventions/resolve-button";
import { ReplyButton } from "@/components/features/interventions/reply-button";

const STATUS_CONFIG: Record<string, { label: string; icon: typeof Clock; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  ACTIVE: { label: "Active", icon: Clock, variant: "destructive" },
  ACKNOWLEDGED: { label: "Seen", icon: MessageSquare, variant: "secondary" },
  RESOLVED: { label: "Resolved", icon: CheckCircle2, variant: "outline" },
};

const TYPE_CONFIG: Record<string, { label: string; color: string }> = {
  REVIEW_TOPIC: { label: "Review Topic", color: "text-blue-600" },
  PRACTICE_CONCEPT: { label: "Practice Concept", color: "text-amber-600" },
  OFFICE_HOURS: { label: "Office Hours", color: "text-purple-600" },
  GENERAL_MESSAGE: { label: "Message", color: "text-zinc-600" },
};

export default async function InterventionsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const courses = await db.course.findMany({
    where: { professorId: session.user.id },
    select: {
      id: true,
      title: true,
      code: true,
      enrollments: {
        include: { student: { select: { id: true, name: true, email: true } } },
      },
    },
  });

  const courseIds = courses.map((c) => c.id);

  const interventions = await db.intervention.findMany({
    where: { courseId: { in: courseIds } },
    include: {
      student: { select: { id: true, name: true, email: true } },
      course: { select: { title: true, code: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const activeCount = interventions.filter((i) => i.status === "ACTIVE").length;
  const acknowledgedCount = interventions.filter((i) => i.status === "ACKNOWLEDGED").length;

  return (
    <>
      <PageHeader
        title="Interventions"
        description="Reach out to students who need help. Track your outreach and their responses."
      />

      <div className="flex items-center gap-4 mb-6">
        <div className="flex gap-2">
          <Badge variant="destructive">
            {activeCount} active
          </Badge>
          <Badge variant="secondary">
            {acknowledgedCount} acknowledged
          </Badge>
        </div>
        <div className="ml-auto flex gap-2">
          {courses.length > 0 && (
            <BulkInterventionDialog
              courses={courses.map((c) => ({
                id: c.id,
                code: c.code,
                title: c.title,
                students: c.enrollments.map((e) => e.student),
              }))}
            />
          )}
          <InterventionCreateDialog courses={courses} />
        </div>
      </div>

      {interventions.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
              <Send className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">No interventions yet</h3>
            <p className="max-w-sm text-center text-sm text-muted-foreground">
              Create an intervention to reach out to a student who may be struggling.
              They&apos;ll see it in their dashboard.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {interventions.map((intervention) => {
            const statusInfo = STATUS_CONFIG[intervention.status] ?? STATUS_CONFIG.ACTIVE;
            const typeInfo = TYPE_CONFIG[intervention.type] ?? TYPE_CONFIG.GENERAL_MESSAGE;
            const StatusIcon = statusInfo.icon;
            return (
              <Card key={intervention.id}>
                <CardContent className="py-4">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5">
                      <AlertTriangle className={`h-4 w-4 ${typeInfo.color}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium text-sm">{intervention.title}</span>
                        <Badge variant={statusInfo.variant} className="text-xs">
                          <StatusIcon className="mr-1 h-3 w-3" />
                          {statusInfo.label}
                        </Badge>
                        <Badge variant="outline" className="text-xs font-normal">
                          {typeInfo.label}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        To <span className="font-medium text-foreground">{intervention.student.name}</span>
                        {" "}in {intervention.course.code}
                      </p>
                      {intervention.message && (
                        <p className="mt-2 text-sm bg-muted/30 rounded-lg p-3 leading-relaxed">
                          {intervention.message}
                        </p>
                      )}
                      <div className="mt-2 flex items-center gap-3">
                        <p className="text-xs text-muted-foreground">
                          {format(intervention.createdAt, "MMM d, yyyy 'at' h:mm a")}
                        </p>
                        <ReplyButton
                          courseId={intervention.courseId}
                          studentId={intervention.student.id}
                          studentName={intervention.student.name ?? "Student"}
                          originalTitle={intervention.title}
                        />
                        {intervention.status !== "RESOLVED" && (
                          <ResolveButton
                            interventionId={intervention.id}
                            courseId={intervention.courseId}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
