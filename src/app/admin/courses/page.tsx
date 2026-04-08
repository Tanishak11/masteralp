import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";
import { BookOpen, Users, ClipboardList, Search, GraduationCap } from "lucide-react";

const PAGE_SIZE = 30;

export default async function AdminCoursesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const universityId = (session.user as Record<string, unknown>).universityId as string | null;
  const resolvedParams = await searchParams;
  const page = Math.max(1, parseInt(String(resolvedParams.page ?? "1"), 10) || 1);
  const q = String(resolvedParams.q ?? "").trim();

  const baseWhere = {
    ...(universityId ? { universityId } : {}),
    ...(q.length >= 2
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" as const } },
            { code: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [totalCount, courses, activeCourseCount, totalEnrollments] = await Promise.all([
    db.course.count({ where: baseWhere }),
    db.course.findMany({
      where: baseWhere,
      select: {
        id: true,
        title: true,
        code: true,
        term: true,
        isActive: true,
        createdAt: true,
        professor: { select: { name: true } },
        _count: {
          select: { enrollments: true, assessments: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.course.count({
      where: { ...(universityId ? { universityId } : {}), isActive: true },
    }),
    db.enrollment.count({
      where: universityId ? { course: { universityId } } : undefined,
    }),
  ]);

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  return (
    <>
      <PageHeader
        title="Courses"
        description="All courses across the institution."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 mb-6">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Total courses</p>
                <p className="text-2xl font-semibold mt-1">{totalCount}</p>
              </div>
              <BookOpen className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Active courses</p>
                <p className="text-2xl font-semibold mt-1">{activeCourseCount}</p>
              </div>
              <ClipboardList className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Total enrollments</p>
                <p className="text-2xl font-semibold mt-1">{totalEnrollments.toLocaleString()}</p>
              </div>
              <Users className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="mb-4">
        <CardContent className="pt-4 pb-4">
          <form method="GET" action="/admin/courses" className="flex items-center gap-2">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <Input
              name="q"
              defaultValue={q}
              placeholder="Search by title or code..."
              className="border-0 shadow-none focus-visible:ring-0 h-9"
            />
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-medium">
            {q ? `Results for "${q}"` : "All courses"} ({totalCount})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {courses.length === 0 ? (
            <div className="text-center py-12">
              <BookOpen className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">
                {q ? "No courses match your search." : "No courses found."}
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {courses.map((course) => (
                <div
                  key={course.id}
                  className="flex items-center gap-3 py-3 border-b last:border-0"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800">
                    <BookOpen className="h-4 w-4 text-zinc-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium truncate">{course.title}</p>
                      <Badge variant="outline" className="text-xs font-mono shrink-0">
                        {course.code}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                      <GraduationCap className="h-3 w-3" />
                      <span className="truncate">{course.professor.name}</span>
                      <span>&middot;</span>
                      <span>{course.term}</span>
                    </div>
                  </div>
                  <Badge
                    variant={course.isActive ? "default" : "secondary"}
                    className="text-xs shrink-0"
                  >
                    {course.isActive ? "Active" : "Inactive"}
                  </Badge>
                  <span className="text-xs text-muted-foreground shrink-0 hidden sm:inline tabular-nums">
                    {course._count.enrollments} student{course._count.enrollments !== 1 ? "s" : ""}
                  </span>
                  <span className="text-xs text-muted-foreground shrink-0 hidden md:inline tabular-nums">
                    {course._count.assessments} assessment{course._count.assessments !== 1 ? "s" : ""}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums shrink-0 hidden lg:inline">
                    {format(course.createdAt, "MMM d, yyyy")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Pagination
        currentPage={page}
        totalPages={totalPages}
        baseHref={q ? `/admin/courses?q=${encodeURIComponent(q)}` : "/admin/courses"}
      />
    </>
  );
}
