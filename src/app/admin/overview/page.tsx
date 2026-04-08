import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/layout/stat-card";
import { Badge } from "@/components/ui/badge";
import { subDays } from "date-fns";
import {
  Users, BookOpen, ClipboardList, TrendingUp, Plug, Shield, Activity, GraduationCap,
} from "lucide-react";
import Link from "next/link";

export default async function AdminOverviewPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const universityId = (session.user as Record<string, unknown>).universityId as string | null;
  const uniFilter = universityId ? { universityId } : {};
  const uniCourseFilter = universityId ? { course: { universityId } } : {};

  const sevenDaysAgo = subDays(new Date(), 7);

  const [
    userCount,
    courseCount,
    assessmentCount,
    enrollmentCount,
    integrationCount,
    professorCount,
    studentCount,
    avgScore,
    recentEvents,
    newUsersWeek,
    attemptsWeek,
  ] = await Promise.all([
    db.user.count({ where: uniFilter }),
    db.course.count({ where: uniFilter }),
    db.assessment.count({ where: uniCourseFilter }),
    db.enrollment.count({ where: uniCourseFilter }),
    db.integration.count({ where: universityId ? { orgId: universityId } : undefined }),
    db.user.count({ where: { role: "PROFESSOR", ...uniFilter } }),
    db.user.count({ where: { role: "STUDENT", ...uniFilter } }),
    db.assessmentAttempt.aggregate({
      where: {
        ...(universityId ? { assessment: { course: { universityId } } } : {}),
        status: "GRADED",
        percentage: { not: null },
      },
      _avg: { percentage: true },
    }),
    db.learningEvent.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
    db.user.count({ where: { ...uniFilter, createdAt: { gte: sevenDaysAgo } } }),
    db.assessmentAttempt.count({
      where: {
        ...(universityId ? { assessment: { course: { universityId } } } : {}),
        createdAt: { gte: sevenDaysAgo },
      },
    }),
  ]);

  const avgPct = avgScore._avg.percentage;

  const stats = [
    { label: "Total users", value: userCount, icon: Users, href: "/admin/users" },
    { label: "Professors", value: professorCount, icon: GraduationCap, href: "/admin/users?q=professor" },
    { label: "Students", value: studentCount, icon: Users, href: "/admin/users?q=student" },
    { label: "Courses", value: courseCount, icon: BookOpen },
    { label: "Assessments", value: assessmentCount, icon: ClipboardList },
    { label: "Enrollments", value: enrollmentCount, icon: TrendingUp },
    { label: "Avg. Score", value: avgPct != null ? `${Math.round(avgPct)}%` : "—", icon: TrendingUp },
    { label: "Integrations", value: integrationCount, icon: Plug, href: "/admin/integrations" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Overview"
        description="Institution-wide metrics and system health."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((stat) => (
          <StatCard
            key={stat.label}
            label={stat.label}
            value={stat.value}
            icon={stat.icon}
            href={stat.href}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/10">
                <Activity className="h-3.5 w-3.5 text-primary" />
              </div>
              Last 7 days
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-border">
              <div className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-muted-foreground">New users</span>
                <span className="font-semibold tabular-nums">{newUsersWeek}</span>
              </div>
              <div className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-muted-foreground">Assessment attempts</span>
                <span className="font-semibold tabular-nums">{attemptsWeek}</span>
              </div>
              <div className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-muted-foreground">Learning events</span>
                <span className="font-semibold tabular-nums">{recentEvents}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/10">
                <Shield className="h-3.5 w-3.5 text-primary" />
              </div>
              Compliance &amp; Security
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-border">
              <div className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-muted-foreground">SSO enabled</span>
                <Badge variant="outline" className="text-xs">Not configured</Badge>
              </div>
              <div className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-muted-foreground">Data retention</span>
                <Badge variant="outline" className="text-xs">Default</Badge>
              </div>
              <div className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-muted-foreground">Audit logging</span>
                <Badge variant="default" className="text-xs">Active</Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/10">
                <Plug className="h-3.5 w-3.5 text-primary" />
              </div>
              Integrations
            </CardTitle>
          </CardHeader>
          <CardContent>
            {integrationCount === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">
                No integrations connected yet.
              </p>
            ) : (
              <p className="text-sm">
                <span className="font-semibold">{integrationCount}</span> integration{integrationCount !== 1 ? "s" : ""} active
              </p>
            )}
            <Link
              href="/admin/integrations"
              className="mt-3 inline-flex items-center gap-1 text-sm text-primary font-medium hover:underline"
            >
              Manage integrations &rarr;
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
