import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/layout/empty-state";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { InterventionCreateDialog } from "@/components/features/interventions/intervention-create-dialog";
import { BulkInterventionDialog } from "@/components/features/interventions/bulk-intervention-dialog";
import { format } from "date-fns";
import { AlertTriangle, CheckCircle2, Clock, MessageSquare } from "lucide-react";
import { ResolveButton } from "@/components/features/interventions/resolve-button";
import { ReplyButton } from "@/components/features/interventions/reply-button";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

const STATUS_CONFIG: Record<string, { label: string; icon: typeof Clock; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  ACTIVE: { label: "Active", icon: Clock, variant: "destructive" },
  ACKNOWLEDGED: { label: "Seen", icon: MessageSquare, variant: "secondary" },
  RESOLVED: { label: "Resolved", icon: CheckCircle2, variant: "outline" },
};

const TYPE_CONFIG: Record<string, { label: string; color: string }> = {
  REVIEW_TOPIC: { label: "Review Topic", color: "text-info" },
  PRACTICE_CONCEPT: { label: "Practice Concept", color: "text-warning" },
  OFFICE_HOURS: { label: "Office Hours", color: "text-purple-600" },
  GENERAL_MESSAGE: { label: "Message", color: "text-muted-foreground" },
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
    <div className="space-y-6">
      <header className="rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex items-start gap-4">
        <AtlasMascot pose="encouraging" size={64} accessory="pointer" animate />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Interventions
          </p>
          <h1 className="page-title">Reach the right student at the right time</h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Atlas surfaces students worth a nudge in the Class Brain dashboard.
            From here, send a follow-up, send a bulk note, or track who responded.
          </p>
        </div>
      </header>

      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex gap-2">
          <Badge
            variant="outline"
            className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-destructive/40 bg-destructive/10 text-destructive"
          >
            {activeCount} active
          </Badge>
          <Badge
            variant="outline"
            className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-thinking/40 bg-thinking-soft text-thinking"
          >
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
        <EmptyState
          mascot="waving"
          title="No interventions yet"
          description="Create an intervention to reach out to a student who may be struggling. They'll see it in their inbox."
          bordered
        />
      ) : (
        <div className="space-y-3">
          {interventions.map((intervention) => {
            const statusInfo = STATUS_CONFIG[intervention.status] ?? STATUS_CONFIG.ACTIVE;
            const typeInfo = TYPE_CONFIG[intervention.type] ?? TYPE_CONFIG.GENERAL_MESSAGE;
            const StatusIcon = statusInfo.icon;
            return (
              <Card key={intervention.id}>
                <CardContent>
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
    </div>
  );
}
