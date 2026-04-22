import { format } from "date-fns";
import { Bug } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  OPEN: "destructive",
  IN_PROGRESS: "default",
  RESOLVED: "outline",
  CLOSED: "secondary",
};
const PRIORITY_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  HIGH: "destructive",
  MEDIUM: "default",
  LOW: "secondary",
};

export default async function OpsBugsPage() {
  const [total, open, highOpen, resolved, recent] = await Promise.all([
    db.bugReport.count(),
    db.bugReport.count({ where: { status: "OPEN" } }),
    db.bugReport.count({ where: { status: "OPEN", priority: "HIGH" } }),
    db.bugReport.count({ where: { status: "RESOLVED" } }),
    db.bugReport.findMany({
      orderBy: [{ priority: "asc" }, { createdAt: "desc" }],
      take: 40,
      include: { reporter: { select: { name: true, email: true } } },
    }),
  ]);

  return (
    <>
      <PageHeader
        title="Bugs"
        description="Cross-tenant triage. AI-summarized where available."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 mb-6">
        <StatCard label="Total bugs" value={total} icon={Bug} />
        <StatCard label="Open" value={open} icon={Bug} />
        <StatCard label="Open · HIGH" value={highOpen} icon={Bug} />
        <StatCard label="Resolved" value={resolved} icon={Bug} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Recent reports</CardTitle>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No bug reports yet.
            </p>
          ) : (
            <ul className="divide-y">
              {recent.map((b) => (
                <li key={b.id} className="py-3">
                  <div className="flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium">{b.title}</p>
                        {b.priority && (
                          <Badge
                            variant={PRIORITY_VARIANT[b.priority] ?? "outline"}
                            className="text-xs"
                          >
                            {b.priority}
                          </Badge>
                        )}
                        <Badge
                          variant={STATUS_VARIANT[b.status] ?? "outline"}
                          className="text-xs"
                        >
                          {b.status}
                        </Badge>
                        {b.category && (
                          <Badge variant="outline" className="text-xs">
                            {b.category}
                          </Badge>
                        )}
                      </div>
                      {b.aiSummary && (
                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                          <span className="font-semibold">AI:</span> {b.aiSummary}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground mt-1">
                        {b.reporter?.email ?? "anonymous"} · {b.route ?? b.pageUrl} · {format(b.createdAt, "MMM d, HH:mm")}
                      </p>
                    </div>
                    {b.prUrl && (
                      <a
                        href={b.prUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs rounded-md border px-2 py-1 shrink-0 hover:bg-muted/40"
                      >
                        Open PR →
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
