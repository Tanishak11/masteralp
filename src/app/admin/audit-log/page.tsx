import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import { ScrollText, Activity, Shield } from "lucide-react";

const EVENT_LABELS: Record<string, { label: string; color: string }> = {
  ASSESSMENT_SUBMITTED: { label: "Assessment submitted", color: "text-blue-600" },
  ASSESSMENT_GRADED: { label: "Assessment graded", color: "text-green-600" },
  STUDY_PLAN_GENERATED: { label: "Study plan generated", color: "text-purple-600" },
  STUDY_PLAN_COMPLETED: { label: "Study plan completed", color: "text-emerald-600" },
  MISSION_COMPLETED: { label: "Mission completed", color: "text-teal-600" },
  MASTERY_UPDATED: { label: "Mastery updated", color: "text-indigo-600" },
  INTERVENTION_CREATED: { label: "Intervention created", color: "text-amber-600" },
  INTERVENTION_ACKNOWLEDGED: { label: "Intervention acknowledged", color: "text-yellow-600" },
  INTERVENTION_RESOLVED: { label: "Intervention resolved", color: "text-green-600" },
  ONBOARDING_COMPLETED: { label: "Onboarding completed", color: "text-sky-600" },
  REPORT_GENERATED: { label: "Report generated", color: "text-violet-600" },
};

const PAGE_SIZE = 50;

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const resolvedParams = await searchParams;
  const page = Math.max(1, parseInt(String(resolvedParams.page ?? "1"), 10) || 1);

  const [totalCount, rawEvents, eventCounts] = await Promise.all([
    db.learningEvent.count(),
    db.learningEvent.findMany({
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.learningEvent.groupBy({
      by: ["type"],
      _count: { id: true },
    }),
  ]);

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const userIds = [...new Set(rawEvents.map((e) => e.userId))];
  const courseIds = [...new Set(rawEvents.map((e) => e.courseId).filter((id): id is string => !!id))];

  const [users, courses] = await Promise.all([
    db.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true, email: true, role: true },
    }),
    db.course.findMany({
      where: { id: { in: courseIds } },
      select: { id: true, code: true, title: true },
    }),
  ]);

  const userMap = new Map(users.map((u) => [u.id, u]));
  const courseMap = new Map(courses.map((c) => [c.id, c]));

  const events = rawEvents.map((e) => ({
    ...e,
    user: userMap.get(e.userId) ?? { name: "Unknown", email: "", role: null },
    course: e.courseId ? courseMap.get(e.courseId) ?? null : null,
  }));

  const totalEvents = eventCounts.reduce((s, e) => s + e._count.id, 0);
  const uniqueUserCount = new Set(rawEvents.map((e) => e.userId)).size;

  return (
    <>
      <PageHeader
        title="Audit Log"
        description="System-wide event log for compliance and monitoring."
      />

      <div className="grid grid-cols-2 gap-4 mb-6 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Total events</p>
                <p className="text-2xl font-semibold mt-1">{totalEvents}</p>
              </div>
              <Activity className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Event types</p>
                <p className="text-2xl font-semibold mt-1">{eventCounts.length}</p>
              </div>
              <ScrollText className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Users (this page)</p>
                <p className="text-2xl font-semibold mt-1">{uniqueUserCount}</p>
              </div>
              <Shield className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Page</p>
                <p className="text-2xl font-semibold mt-1">{page} / {totalPages}</p>
              </div>
              <Activity className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
      </div>

      {page === 1 && (
        <Card className="mb-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium">Event breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {eventCounts
                .sort((a, b) => b._count.id - a._count.id)
                .map((ec) => {
                  const config = EVENT_LABELS[ec.type];
                  return (
                    <Badge key={ec.type} variant="outline" className="text-xs font-normal py-1">
                      <span className={config?.color ?? "text-zinc-600"}>
                        {config?.label ?? ec.type}
                      </span>
                      <span className="ml-1.5 font-semibold">{ec._count.id}</span>
                    </Badge>
                  );
                })}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-medium">
            Events ({(page - 1) * PAGE_SIZE + 1}&ndash;{Math.min(page * PAGE_SIZE, totalCount)} of {totalCount})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              No events recorded yet.
            </p>
          ) : (
            <div className="space-y-1">
              {events.map((event) => {
                const config = EVENT_LABELS[event.type];
                return (
                  <div
                    key={event.id}
                    className="flex items-center gap-3 py-2 border-b last:border-0 text-sm"
                  >
                    <span className="text-xs text-muted-foreground tabular-nums shrink-0 w-36">
                      {format(event.createdAt, "MMM d, HH:mm:ss")}
                    </span>
                    <Badge variant="outline" className="text-xs font-normal shrink-0">
                      <span className={config?.color ?? "text-zinc-600"}>
                        {config?.label ?? event.type}
                      </span>
                    </Badge>
                    <span className="truncate text-muted-foreground">
                      {event.user.name ?? event.user.email}
                      {event.user.role && (
                        <span className="text-xs ml-1">({event.user.role.toLowerCase()})</span>
                      )}
                    </span>
                    {event.course && (
                      <span className="text-xs text-muted-foreground shrink-0">
                        {event.course.code}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Pagination currentPage={page} totalPages={totalPages} baseHref="/admin/audit-log" />
    </>
  );
}
