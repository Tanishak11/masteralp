import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";
import { Users, GraduationCap, Shield, BookOpen, Search } from "lucide-react";

const ROLE_CONFIG: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
  STUDENT: { label: "Student", variant: "outline" },
  PROFESSOR: { label: "Professor", variant: "default" },
  TEACHING_ASSISTANT: { label: "TA", variant: "secondary" },
  UNIVERSITY_ADMIN: { label: "Admin", variant: "destructive" },
};

const PAGE_SIZE = 30;

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const resolvedParams = await searchParams;
  const page = Math.max(1, parseInt(String(resolvedParams.page ?? "1"), 10) || 1);
  const q = String(resolvedParams.q ?? "").trim();

  const where = q.length >= 2
    ? {
        OR: [
          { name: { contains: q, mode: "insensitive" as const } },
          { email: { contains: q, mode: "insensitive" as const } },
        ],
      }
    : {};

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
        onboardedAt: true,
        _count: {
          select: {
            enrollments: true,
            taughtCourses: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.user.groupBy({
      by: ["role"],
      _count: { id: true },
    }),
  ]);

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const totalUsers = roleCounts.reduce((s, r) => s + r._count.id, 0);

  const roleStats = Object.fromEntries(
    roleCounts.map((r) => [r.role, r._count.id])
  );

  return (
    <>
      <PageHeader
        title="Users"
        description="Manage all platform users across the institution."
      />

      <div className="grid grid-cols-2 gap-4 mb-6 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Total users</p>
                <p className="text-2xl font-semibold mt-1">{totalUsers}</p>
              </div>
              <Users className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Students</p>
                <p className="text-2xl font-semibold mt-1">{roleStats.STUDENT ?? 0}</p>
              </div>
              <GraduationCap className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Professors</p>
                <p className="text-2xl font-semibold mt-1">{roleStats.PROFESSOR ?? 0}</p>
              </div>
              <BookOpen className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Admins</p>
                <p className="text-2xl font-semibold mt-1">{roleStats.UNIVERSITY_ADMIN ?? 0}</p>
              </div>
              <Shield className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="mb-4">
        <CardContent className="pt-4 pb-4">
          <form method="GET" action="/admin/users" className="flex items-center gap-2">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <Input
              name="q"
              defaultValue={q}
              placeholder="Search by name or email..."
              className="border-0 shadow-none focus-visible:ring-0 h-9"
            />
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-medium">
            {q ? `Results for "${q}"` : "All users"} ({totalCount})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {users.length === 0 ? (
            <div className="text-center py-12">
              <Users className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">
                {q ? "No users match your search." : "No users found."}
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {users.map((user) => {
                const rc = ROLE_CONFIG[user.role] ?? { label: user.role, variant: "outline" as const };
                const context =
                  user.role === "STUDENT"
                    ? `${user._count.enrollments} course${user._count.enrollments !== 1 ? "s" : ""}`
                    : user.role === "PROFESSOR"
                    ? `${user._count.taughtCourses} course${user._count.taughtCourses !== 1 ? "s" : ""}`
                    : "";

                return (
                  <div
                    key={user.id}
                    className="flex items-center gap-3 py-3 border-b last:border-0"
                  >
                    <div className="h-9 w-9 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-xs font-medium shrink-0">
                      {user.name
                        ?.split(" ")
                        .map((n) => n[0])
                        .join("")
                        .toUpperCase()
                        .slice(0, 2) ?? "?"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{user.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                    </div>
                    <Badge variant={rc.variant} className="text-xs shrink-0">
                      {rc.label}
                    </Badge>
                    {context && (
                      <span className="text-xs text-muted-foreground shrink-0 hidden sm:inline">
                        {context}
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground tabular-nums shrink-0 hidden md:inline">
                      {format(user.createdAt, "MMM d, yyyy")}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Pagination
        currentPage={page}
        totalPages={totalPages}
        baseHref={q ? `/admin/users?q=${encodeURIComponent(q)}` : "/admin/users"}
      />
    </>
  );
}
