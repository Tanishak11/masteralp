import Link from "next/link";
import { notFound } from "next/navigation";
import { format, subDays } from "date-fns";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Users, BookOpen, DollarSign, Activity } from "lucide-react";
import { db } from "@/lib/db";

const SEAT_PRICE = 49;

export default async function OpsUniversityDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const uni = await db.university.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      slug: true,
      domain: true,
      ssoEnabled: true,
      createdAt: true,
      _count: { select: { users: true, courses: true, integrations: true } },
    },
  });
  if (!uni) notFound();

  const since7 = subDays(new Date(), 7);

  const [roles, payments, recentCourses, recentUsers, activeAgg, paidCount] =
    await Promise.all([
      db.user.groupBy({
        by: ["role"],
        where: { universityId: id, deletedAt: null },
        _count: { id: true },
      }),
      db.user.groupBy({
        by: ["paymentStatus"],
        where: { universityId: id, deletedAt: null },
        _count: { id: true },
      }),
      db.course.findMany({
        where: { universityId: id },
        select: {
          id: true,
          title: true,
          code: true,
          isActive: true,
          createdAt: true,
          professor: { select: { name: true } },
          _count: { select: { enrollments: true, assessments: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      db.user.findMany({
        where: { universityId: id, deletedAt: null },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          paymentStatus: true,
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      db.$queryRawUnsafe<Array<{ count: bigint }>>(
        `SELECT COUNT(DISTINCT le."userId")::bigint AS count
         FROM "learning_events" le
         JOIN "users" u ON u.id = le."userId"
         WHERE le."createdAt" >= $1 AND u."universityId" = $2`,
        since7,
        id
      ),
      db.user.count({
        where: { universityId: id, deletedAt: null, paymentStatus: "PAID" },
      }),
    ]);

  const roleCount = (r: string) =>
    roles.find((x) => x.role === r)?._count.id ?? 0;
  const payCount = (p: string) =>
    payments.find((x) => x.paymentStatus === p)?._count.id ?? 0;
  const activeLast7d = Number(activeAgg[0]?.count ?? 0);

  return (
    <>
      <div className="mb-2">
        <Link
          href="/ops/universities"
          className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
        >
          <ArrowLeft className="h-4 w-4" />
          All universities
        </Link>
      </div>
      <PageHeader
        title={uni.name}
        description={`${uni.slug}${uni.domain ? ` · ${uni.domain}` : ""} · created ${format(uni.createdAt, "MMM d, yyyy")}`}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 mb-6">
        <StatCard label="Total users" value={uni._count.users} icon={Users} />
        <StatCard label="Courses" value={uni._count.courses} icon={BookOpen} />
        <StatCard
          label="Paying"
          value={paidCount}
          icon={DollarSign}
          trend={{ value: `$${paidCount * SEAT_PRICE}/mo est.`, positive: paidCount > 0 }}
        />
        <StatCard label="Active 7d" value={activeLast7d} icon={Activity} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <Card>
          <CardHeader>
            <CardTitle className="font-medium">Role breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Admins</dt>
              <dd className="tabular-nums text-right">{roleCount("UNIVERSITY_ADMIN")}</dd>
              <dt className="text-muted-foreground">Professors</dt>
              <dd className="tabular-nums text-right">{roleCount("PROFESSOR")}</dd>
              <dt className="text-muted-foreground">Teaching assistants</dt>
              <dd className="tabular-nums text-right">{roleCount("TEACHING_ASSISTANT")}</dd>
              <dt className="text-muted-foreground">Students</dt>
              <dd className="tabular-nums text-right">{roleCount("STUDENT")}</dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-medium">Payment breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Paid</dt>
              <dd className="tabular-nums text-right text-success">
                {payCount("PAID")}
              </dd>
              <dt className="text-muted-foreground">Unpaid</dt>
              <dd className="tabular-nums text-right">{payCount("UNPAID")}</dd>
              <dt className="text-muted-foreground">Cancelled</dt>
              <dd className="tabular-nums text-right">{payCount("CANCELLED")}</dd>
              <dt className="text-muted-foreground">Exempt</dt>
              <dd className="tabular-nums text-right">{payCount("EXEMPT")}</dd>
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="font-medium">Recent courses</CardTitle>
        </CardHeader>
        <CardContent>
          {recentCourses.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">No courses yet.</p>
          ) : (
            <ul className="divide-y">
              {recentCourses.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {c.code}: {c.title}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {c.professor?.name ?? "No professor"} · {c._count.enrollments} students · {c._count.assessments} assessments
                    </p>
                  </div>
                  {!c.isActive && (
                    <Badge variant="outline" className="text-xs">
                      Inactive
                    </Badge>
                  )}
                  <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                    {format(c.createdAt, "MMM d")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Recent users</CardTitle>
        </CardHeader>
        <CardContent>
          {recentUsers.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">No users yet.</p>
          ) : (
            <ul className="divide-y">
              {recentUsers.map((u) => (
                <li key={u.id} className="flex items-center gap-3 py-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{u.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {u.email}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-xs shrink-0">
                    {u.role}
                  </Badge>
                  <Badge variant="outline" className="text-xs shrink-0">
                    {u.paymentStatus}
                  </Badge>
                  <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                    {format(u.createdAt, "MMM d")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
