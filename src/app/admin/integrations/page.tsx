import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import {
  Plug,
  BookOpen,
  Users,
  Database,
  BarChart3,
  CheckCircle2,
  AlertTriangle,
  Clock,
} from "lucide-react";
import { AvailableIntegrations } from "@/components/features/integrations/available-integrations";

const TYPE_CONFIG: Record<string, { label: string; icon: typeof Plug; description: string }> = {
  LMS: { label: "LMS", icon: BookOpen, description: "Learning Management System (Canvas, Blackboard, Moodle)" },
  ROSTER: { label: "Roster", icon: Users, description: "Student roster and enrollment sync" },
  CONTENT: { label: "Content", icon: Database, description: "Question banks and course materials" },
  ASSESSMENT_BANK: { label: "Assessment Bank", icon: BarChart3, description: "External assessment and test banks" },
  ANALYTICS: { label: "Analytics", icon: BarChart3, description: "Analytics and reporting platforms" },
};

const STATUS_CONFIG: Record<string, { label: string; icon: typeof CheckCircle2; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  CONNECTED: { label: "Connected", icon: CheckCircle2, variant: "default" },
  DISCONNECTED: { label: "Disconnected", icon: AlertTriangle, variant: "destructive" },
  PENDING: { label: "Pending", icon: Clock, variant: "secondary" },
  ERROR: { label: "Error", icon: AlertTriangle, variant: "destructive" },
};

export default async function IntegrationsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const universityId = (session.user as Record<string, unknown>).universityId as string | null;

  const integrations = universityId
    ? await db.integration.findMany({
        where: { orgId: universityId },
        include: {
          syncJobs: {
            orderBy: { startedAt: "desc" },
            take: 1,
          },
        },
        orderBy: { createdAt: "desc" },
      })
    : [];

  return (
    <>
      <PageHeader
        title="Integrations"
        description="Connect external systems for roster sync, content import, and analytics."
      />

      {integrations.length > 0 && (
        <div className="space-y-4 mb-8">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Active connections
          </h2>
          {integrations.map((integration) => {
            const typeInfo = TYPE_CONFIG[integration.type] ?? TYPE_CONFIG.LMS;
            const statusInfo = STATUS_CONFIG[integration.status] ?? STATUS_CONFIG.PENDING;
            const StatusIcon = statusInfo.icon;
            const TypeIcon = typeInfo.icon;
            const lastSync = integration.syncJobs[0];

            return (
              <Card key={integration.id}>
                <CardContent className="py-4">
                  <div className="flex items-start gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800">
                      <TypeIcon className="h-5 w-5 text-zinc-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium text-sm">{integration.name}</span>
                        <Badge variant={statusInfo.variant} className="text-xs">
                          <StatusIcon className="mr-1 h-3 w-3" />
                          {statusInfo.label}
                        </Badge>
                        <Badge variant="outline" className="text-xs font-normal">
                          {typeInfo.label}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Connected {format(integration.createdAt, "MMM d, yyyy")}
                      </p>
                      {lastSync?.startedAt && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Last sync: {format(lastSync.startedAt, "MMM d, h:mm a")}
                          {lastSync.status === "COMPLETED" && " (success)"}
                          {lastSync.status === "FAILED" && " (failed)"}
                        </p>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4">
          Available integrations
        </h2>
        <AvailableIntegrations
          connectedTypes={integrations.map((i) => i.type)}
        />
        <p className="mt-4 text-xs text-muted-foreground">
          Integration connections are configured per-institution. Contact support for custom integration setup.
        </p>
      </div>
    </>
  );
}
