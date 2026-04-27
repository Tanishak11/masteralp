import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { Sparkles, BookOpen, ArrowRight } from "lucide-react";

export const dynamic = "force-dynamic";

type Props = {
  /// Optional `?course=<id>` redirect shim. Lets old bookmarks like
  /// `/student/mastery-path?course=abc` jump straight to the new course-scoped
  /// landing page without the picker step.
  searchParams: Promise<{ course?: string }>;
};

export default async function MasteryPathPicker({ searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { course } = await searchParams;
  if (course) {
    const enrolled = await db.enrollment.findUnique({
      where: { courseId_studentId: { courseId: course, studentId: session.user.id } },
      select: { courseId: true },
    });
    if (enrolled) {
      redirect(`/student/courses/${enrolled.courseId}/mastery-path/today`);
    }
  }

  const enrollments = await db.enrollment.findMany({
    where: { studentId: session.user.id },
    orderBy: { enrolledAt: "desc" },
    select: {
      courseId: true,
      course: {
        select: {
          title: true,
          code: true,
        },
      },
    },
  });

  const caches = enrollments.length
    ? await db.pathPlanCache.findMany({
        where: {
          studentId: session.user.id,
          courseId: { in: enrollments.map((e) => e.courseId) },
        },
        select: { courseId: true, payload: true },
      })
    : [];
  const cacheByCourse = new Map(caches.map((c) => [c.courseId, c]));

  if (enrollments.length === 0) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-12">
        <div className="rounded-2xl border bg-card p-8 text-center shadow-sm">
          <Sparkles className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
          <h1 className="text-xl font-semibold">No courses yet</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Join a course to start building your mastery path.
          </p>
          <Link
            href="/student/join"
            className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background hover:opacity-90"
          >
            Join a course
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  if (enrollments.length === 1) {
    redirect(`/student/courses/${enrollments[0].courseId}/mastery-path/today`);
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Pick a course</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Each course has its own mastery path. Choose which one you&apos;d like to work on.
        </p>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2">
        {enrollments.map((e) => {
          const payload = cacheByCourse.get(e.courseId)?.payload as
            | { projectedGrade?: { score?: number; label?: string } }
            | null;
          const score = payload?.projectedGrade?.score;
          const label = payload?.projectedGrade?.label;
          return (
            <li key={e.courseId}>
              <Link
                href={`/student/courses/${e.courseId}/mastery-path/today`}
                className="flex h-full flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm transition-all hover:border-foreground/30 hover:shadow-md"
              >
                <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
                  <BookOpen className="h-3.5 w-3.5" />
                  {e.course.code ?? "Course"}
                </div>
                <h2 className="text-base font-semibold leading-tight">
                  {e.course.title}
                </h2>
                {typeof score === "number" ? (
                  <div className="mt-auto flex items-baseline gap-2">
                    <span className="text-2xl font-bold tabular-nums">
                      {Math.round(score)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {label ?? "AlpScore"}
                    </span>
                  </div>
                ) : (
                  <span className="mt-auto text-xs text-muted-foreground">
                    No plan yet — open to generate
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
