import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { format } from "date-fns";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Clock, CheckCircle2, XCircle, UserCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { ApprovalActions } from "@/components/features/approvals/approval-actions";

export const metadata = { title: "Professor approvals" };

type Status = "PENDING" | "APPROVED" | "REJECTED";

const STATUS_STYLE: Record<Status, string> = {
  PENDING: "bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-400",
  APPROVED: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30 dark:text-emerald-400",
  REJECTED: "bg-destructive/10 text-destructive border-destructive/30",
};

export default async function AdminProfessorApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "UNIVERSITY_ADMIN") redirect("/");

  const { status } = await searchParams;
  const filter: Status =
    status === "APPROVED" || status === "REJECTED" ? status : "PENDING";

  const professors = await db.user.findMany({
    where: { role: "PROFESSOR", approvalStatus: filter },
    orderBy: filter === "PENDING" ? { createdAt: "asc" } : { approvalActedAt: "desc" },
    select: {
      id: true,
      name: true,
      email: true,
      approvalStatus: true,
      approvalActedAt: true,
      approvalReason: true,
      createdAt: true,
    },
    take: 500,
  });

  const allCounts = await db.user.groupBy({
    by: ["approvalStatus"],
    where: { role: "PROFESSOR" },
    _count: { id: true },
  });
  const countOf = (s: Status) =>
    allCounts.find((c) => c.approvalStatus === s)?._count.id ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Professor approvals"
        description="New professors need admin approval before they can access the platform. Students and demo-domain professors are auto-approved."
      />

      <div className="grid grid-cols-3 gap-3">
        <StatCard label="Pending" value={countOf("PENDING")} icon={Clock} />
        <StatCard label="Approved" value={countOf("APPROVED")} icon={CheckCircle2} />
        <StatCard label="Rejected" value={countOf("REJECTED")} icon={XCircle} />
      </div>

      <div className="flex flex-wrap gap-1.5 text-xs">
        <FilterChip
          label={`Pending · ${countOf("PENDING")}`}
          href="/admin/professor-approvals"
          active={filter === "PENDING"}
        />
        <FilterChip
          label="Approved"
          href="/admin/professor-approvals?status=APPROVED"
          active={filter === "APPROVED"}
        />
        <FilterChip
          label="Rejected"
          href="/admin/professor-approvals?status=REJECTED"
          active={filter === "REJECTED"}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">
            Professors — {filter.toLowerCase()} ({professors.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {professors.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <UserCheck className="mx-auto h-10 w-10 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">
                {filter === "PENDING"
                  ? "No professors waiting. You're all caught up."
                  : `No ${filter.toLowerCase()} professors.`}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              <div className="hidden grid-cols-[1fr_1fr_110px_140px_auto] gap-3 px-1 pb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70 md:grid">
                <span>Name</span>
                <span>Email</span>
                <span>Status</span>
                <span>
                  {filter === "PENDING" ? "Registered" : "Acted on"}
                </span>
                <span className="text-right">Actions</span>
              </div>
              {professors.map((p) => (
                <div
                  key={p.id}
                  className="grid grid-cols-[1fr_auto] gap-2 py-3 text-sm md:grid-cols-[1fr_1fr_110px_140px_auto] md:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground md:hidden truncate">
                      {p.email}
                    </p>
                  </div>
                  <span className="hidden truncate text-muted-foreground md:block">
                    {p.email}
                  </span>
                  <div>
                    <Badge
                      variant="outline"
                      className={cn("justify-center", STATUS_STYLE[p.approvalStatus as Status])}
                    >
                      {p.approvalStatus}
                    </Badge>
                  </div>
                  <span className="hidden text-xs text-muted-foreground md:block">
                    {filter === "PENDING"
                      ? format(p.createdAt, "MMM d, yyyy")
                      : p.approvalActedAt
                        ? format(p.approvalActedAt, "MMM d, yyyy")
                        : "—"}
                  </span>
                  <div className="md:text-right col-span-2 md:col-span-1">
                    {p.approvalStatus === "PENDING" ? (
                      <ApprovalActions
                        professorId={p.id}
                        professorName={p.name}
                      />
                    ) : p.approvalStatus === "REJECTED" && p.approvalReason ? (
                      <p className="text-xs text-muted-foreground italic max-w-sm md:ml-auto">
                        &ldquo;{p.approvalReason}&rdquo;
                      </p>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function FilterChip({ label, href, active }: { label: string; href: string; active: boolean }) {
  return (
    <a
      href={href}
      className={cn(
        "rounded-full px-2.5 py-1 transition-colors",
        active
          ? "bg-primary/10 text-primary"
          : "border border-border text-muted-foreground hover:text-foreground hover:bg-accent",
      )}
    >
      {label}
    </a>
  );
}
