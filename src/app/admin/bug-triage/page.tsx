import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Bug, AlertTriangle, Clock, CheckCircle2 } from "lucide-react";
import { BugTriageTable } from "@/components/features/bugs/bug-triage-table";

export const metadata = { title: "Bug Triage" };

export default async function BugTriagePage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "UNIVERSITY_ADMIN") redirect("/");

  const bugs = await db.bugReport.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      reporter: { select: { id: true, name: true, email: true, role: true } },
    },
  });

  const priorityOrder: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  const sorted = [...bugs].sort((a, b) => {
    const ap = a.priority ? priorityOrder[a.priority] ?? 3 : 3;
    const bp = b.priority ? priorityOrder[b.priority] ?? 3 : 3;
    if (ap !== bp) return ap - bp;
    return b.createdAt.getTime() - a.createdAt.getTime();
  });

  const counts = {
    total: bugs.length,
    open: bugs.filter((b) => b.status === "OPEN").length,
    high: bugs.filter((b) => b.priority === "HIGH" && b.status !== "RESOLVED" && b.status !== "WONTFIX").length,
    resolved: bugs.filter((b) => b.status === "RESOLVED").length,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bug Triage"
        description="Incoming bug reports from professors and students. AI triage assigns priority; you review and act."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total" value={counts.total} icon={Bug} />
        <StatCard label="Awaiting triage" value={counts.open} icon={Clock} />
        <StatCard label="Active high-priority" value={counts.high} icon={AlertTriangle} />
        <StatCard label="Resolved" value={counts.resolved} icon={CheckCircle2} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Reports</CardTitle>
        </CardHeader>
        <CardContent>
          <BugTriageTable
            bugs={sorted.map((b) => ({
              id: b.id,
              title: b.title,
              description: b.description,
              status: b.status,
              priority: b.priority,
              category: b.category,
              pageUrl: b.pageUrl,
              route: b.route,
              userAgent: b.userAgent,
              aiSummary: b.aiSummary,
              aiRationale: b.aiRationale,
              aiTriagedAt: b.aiTriagedAt ? b.aiTriagedAt.toISOString() : null,
              aiProposal: b.aiProposal as unknown as {
                rationale: string;
                changes: {
                  path: string;
                  unifiedDiff: string;
                  originalContent: string | null;
                  newContent: string;
                  stats: { added: number; removed: number; hunks: number };
                }[];
                generatedAt: string;
              } | null,
              prUrl: b.prUrl,
              createdAt: b.createdAt.toISOString(),
              reporter: b.reporter
                ? {
                    name: b.reporter.name,
                    email: b.reporter.email,
                    role: b.reporter.role,
                  }
                : null,
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
