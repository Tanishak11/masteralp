import Link from "next/link";
import { format } from "date-fns";
import {
  Users,
  GraduationCap,
  Shield,
  BookOpen,
  Search,
  Archive,
  Sparkles,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Pagination } from "@/components/layout/pagination";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { DeleteUserDialog } from "@/components/features/admin/delete-user-dialog";
import { RestoreUserButton } from "@/components/features/admin/restore-user-button";

const ROLE_CONFIG: Record<
  string,
  { label: string; variant: "default" | "secondary" | "outline" | "destructive" }
> = {
  STUDENT: { label: "Student", variant: "outline" },
  PROFESSOR: { label: "Professor", variant: "default" },
  TEACHING_ASSISTANT: { label: "TA", variant: "secondary" },
  UNIVERSITY_ADMIN: { label: "Admin", variant: "destructive" },
  MASTERALP_STAFF: { label: "Staff", variant: "default" },
};

const PAGE_SIZE = 30;

type StatusFilter = "active" | "archived" | "all";

export default async function OpsUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  const resolved = await searchParams;
  const page = Math.max(1, parseInt(String(resolved.page ?? "1"), 10) || 1);
  const q = String(resolved.q ?? "").trim();
  const rawStatus = String(resolved.status ?? "active");
  const status: StatusFilter =
    rawStatus === "archived"
      ? "archived"
      : rawStatus === "all"
      ? "all"
      : "active";

  const statusWhere =
    status === "active"
      ? { deletedAt: null }
      : status === "archived"
      ? { deletedAt: { not: null } }
      : {};

  const searchWhere =
    q.length >= 2
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {};

  const where = { ...statusWhere, ...searchWhere };

  const [totalCount, users, roleCounts] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        deletedAt: true,
        paymentStatus: true,
        university: { select: { name: true, slug: true } },
        _count: { select: { enrollments: true, taughtCourses: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.user.groupBy({
      by: ["role"],
      where: { deletedAt: null },
      _count: { id: true },
    }),
  ]);

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const roleStats = Object.fromEntries(
    roleCounts.map((r) => [r.role, r._count.id])
  );
  const totalUsers = roleCounts.reduce((s, r) => s + r._count.id, 0);

  const baseHref = (override: Partial<{ q: string; status: StatusFilter }>) => {
    const params = new URLSearchParams();
    if (override.q ?? q) params.set("q", override.q ?? q);
    const s = override.status ?? status;
    if (s !== "active") params.set("status", s);
    const qs = params.toString();
    return qs ? `/ops/users?${qs}` : "/ops/users";
  };

  return (
    <>
      <PageHeader
        title="Users (cross-tenant)"
        description="Every user across every university. Archive blocks sign-in; permanent delete is irreversible."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 mb-4">
        <StatCard label="Total users" value={totalUsers} icon={Users} />
        <StatCard label="Students" value={roleStats.STUDENT ?? 0} icon={GraduationCap} />
        <StatCard label="Professors" value={roleStats.PROFESSOR ?? 0} icon={BookOpen} />
        <StatCard
          label="Admins & staff"
          value={(roleStats.UNIVERSITY_ADMIN ?? 0) + (roleStats.MASTERALP_STAFF ?? 0)}
          icon={Shield}
        />
      </div>

      <Card className="mb-4">
        <CardContent className="pt-4 pb-4 flex items-center gap-2 flex-wrap">
          <form method="GET" action="/ops/users" className="flex items-center gap-2 flex-1 min-w-[200px]">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <Input
              name="q"
              defaultValue={q}
              placeholder="Search across all universities..."
              className="border-0 shadow-none focus-visible:ring-0 h-9"
            />
            {status !== "active" && (
              <input type="hidden" name="status" value={status} />
            )}
          </form>
          <div className="flex items-center gap-1 text-xs">
            {(["active", "archived", "all"] as const).map((s) => (
              <Link
                key={s}
                href={baseHref({ status: s })}
                className={`rounded-md border px-2.5 py-1 ${
                  status === s
                    ? "bg-primary/10 border-primary/30 text-primary"
                    : "hover:bg-muted/40"
                }`}
              >
                {s === "active" ? "Active" : s === "archived" ? "Archived" : "All"}
              </Link>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">
            {q ? `Results for "${q}"` : status === "archived" ? "Archived users" : "Active users"} ({totalCount})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {users.length === 0 ? (
            <div className="text-center py-12">
              <Users className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">
                {q ? "No users match your search." : "No users in this view."}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {users.map((u) => {
                const rc = ROLE_CONFIG[u.role] ?? { label: u.role, variant: "outline" as const };
                const disabledReason =
                  u.id === session?.user?.id
                    ? "You can't delete yourself"
                    : u.role === "MASTERALP_STAFF"
                    ? "Manage staff from /ops/team"
                    : undefined;
                const isStaff = u.role === "MASTERALP_STAFF";
                return (
                  <li
                    key={u.id}
                    className="flex items-center gap-3 py-2.5"
                  >
                    <div className="h-9 w-9 rounded-full bg-muted flex items-center justify-center text-xs font-medium shrink-0">
                      {u.name?.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2) ?? "?"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">
                        {u.name}
                        {u.deletedAt && (
                          <span className="ml-2 text-xs text-muted-foreground inline-flex items-center gap-1">
                            <Archive className="h-3 w-3" />
                            archived
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                    </div>
                    <Badge variant={rc.variant} className="text-xs shrink-0">
                      {isStaff && <Sparkles className="mr-1 h-3 w-3" />}
                      {rc.label}
                    </Badge>
                    <span className="text-xs text-muted-foreground shrink-0 hidden sm:inline">
                      {u.university?.slug ?? "—"}
                    </span>
                    <span className="text-xs text-muted-foreground shrink-0 hidden md:inline">
                      {u.paymentStatus}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums shrink-0 hidden md:inline">
                      {format(u.createdAt, "MMM d, yyyy")}
                    </span>
                    {u.deletedAt ? (
                      <RestoreUserButton userId={u.id} email={u.email} />
                    ) : (
                      <DeleteUserDialog
                        user={{
                          id: u.id,
                          name: u.name,
                          email: u.email,
                          role: u.role,
                        }}
                        disabledReason={disabledReason}
                        callerRole={session?.user?.role}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Pagination
        currentPage={page}
        totalPages={totalPages}
        baseHref={baseHref({})}
      />
    </>
  );
}
