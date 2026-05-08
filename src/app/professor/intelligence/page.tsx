import Link from "next/link";
import { redirect } from "next/navigation";
import { Brain, ArrowRight, BookOpen, Activity } from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { format } from "date-fns";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { EmptyState } from "@/components/layout/empty-state";

export const dynamic = "force-dynamic";

/**
 * UX Wave 4 — top-level Intelligence (Class Brain) entry surface.
 *
 * Lists every course this professor owns and shows the freshness of
 * each course's most recent CohortSnapshot. Click a course to enter
 * the per-course Class Brain dashboard.
 */
export default async function IntelligenceIndexPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const courses = await db.course.findMany({
    where: { professorId: session.user.id },
    orderBy: { updatedAt: "desc" },
    select: { id: true, code: true, title: true, term: true },
  });

  const snapshots = courses.length
    ? await db.cohortSnapshot.findMany({
        where: { courseId: { in: courses.map((c) => c.id) } },
        orderBy: { capturedAt: "desc" },
        distinct: ["courseId"],
        select: { courseId: true, capturedAt: true, studentN: true },
      })
    : [];
  const snapByCourse = new Map(snapshots.map((s) => [s.courseId, s]));

  return (
    <div className="space-y-6">
      <header className="rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex items-start gap-4">
        <AtlasMascot pose="focused" size={64} accessory="magnifier" animate />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Class Brain · Intelligence
          </p>
          <h1 className="page-title">What every cohort needs next</h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Atlas reads the most recent BKT, misconception memory, and
            error-type telemetry across your courses every night. Pick a
            course to drill into the dashboard.
          </p>
        </div>
      </header>

      {courses.length === 0 ? (
        <EmptyState
          mascot="lost"
          title="No courses yet"
          description="Class Brain lights up the moment you create a course. Visit Courses to set one up."
          bordered
          action={{ label: "Create a course", href: "/professor/courses" }}
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => {
            const snap = snapByCourse.get(c.id);
            const fresh = snap
              ? Date.now() - snap.capturedAt.getTime() < 36 * 60 * 60 * 1000
              : false;
            return (
              <li key={c.id}>
                <Link
                  href={`/professor/courses/${c.id}/intelligence`}
                  className="group block rounded-card border border-border bg-card p-5 shadow-depth-1 hover:shadow-depth-2 transition-shadow ease-snap"
                >
                  <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                    <Brain className="h-3 w-3 text-thinking" />
                    {c.code} · {c.term}
                  </div>
                  <p className="mt-1 text-base font-bold text-ink-strong tracking-tight">
                    {c.title}
                  </p>
                  <p className="mt-3 text-xs text-ink-muted flex items-center gap-1.5">
                    <Activity
                      className={
                        fresh
                          ? "h-3 w-3 text-progress-deep"
                          : snap
                            ? "h-3 w-3 text-momentum-deep"
                            : "h-3 w-3 text-ink-subtle"
                      }
                    />
                    {snap
                      ? `Snapshot · ${format(snap.capturedAt, "MMM d HH:mm")} · ${snap.studentN} students`
                      : "No snapshot yet — click to refresh"}
                  </p>
                  <p className="mt-4 inline-flex items-center gap-1 text-[12px] font-semibold text-thinking group-hover:translate-x-0.5 transition-transform">
                    Open dashboard
                    <ArrowRight className="h-3 w-3" />
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-[11px] text-ink-subtle leading-relaxed flex items-start gap-2 pt-3 border-t border-border">
        <BookOpen className="h-3 w-3 mt-0.5 shrink-0" />
        Cohort snapshots regenerate nightly. To refresh on demand,
        open a course's dashboard and click <span className="font-semibold">Refresh now</span>.
      </p>
    </div>
  );
}
