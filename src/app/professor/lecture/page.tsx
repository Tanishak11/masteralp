import Link from "next/link";
import { redirect } from "next/navigation";
import { Radio, ArrowRight, BookOpen, Calendar } from "lucide-react";
import { format } from "date-fns";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { EmptyState } from "@/components/layout/empty-state";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * UX Wave 4 — top-level Lecture Live entry surface.
 *
 * Lists every course this professor owns + surfaces:
 *   - Active lecture session (if any) — primary CTA "Open podium"
 *   - Most recent ended sessions — read-only review
 *
 * Shown only when the prof actually has lectures; empty state otherwise.
 */
export default async function LectureIndexPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const courses = await db.course.findMany({
    where: { professorId: session.user.id },
    orderBy: { updatedAt: "desc" },
    select: { id: true, code: true, title: true },
  });

  const dbAny = db as unknown as {
    lectureSession?: {
      findMany: (args: unknown) => Promise<
        Array<{ id: string; courseId: string; startedAt: Date; endedAt: Date | null }>
      >;
    };
  };

  let lectures: Array<{ id: string; courseId: string; startedAt: Date; endedAt: Date | null }> = [];
  if (dbAny.lectureSession && courses.length > 0) {
    try {
      lectures = await dbAny.lectureSession.findMany({
        where: { courseId: { in: courses.map((c) => c.id) } },
        orderBy: { startedAt: "desc" },
        take: 12,
        select: { id: true, courseId: true, startedAt: true, endedAt: true },
      });
    } catch { /* ignore */ }
  }

  const courseById = new Map(courses.map((c) => [c.id, c]));
  const active = lectures.filter((l) => l.endedAt === null);
  const recent = lectures.filter((l) => l.endedAt !== null).slice(0, 6);

  return (
    <div className="space-y-6">
      <header className="rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex items-start gap-4">
        <AtlasMascot pose="encouraging" size={64} accessory="pointer" animate />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Lecture Live
          </p>
          <h1 className="page-title">Your in-room copilot</h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Atlas listens while you teach, surfaces a calm pulse-meter +
            transcript, and whispers a card the moment the room loses
            you. Designed for second-screen on the podium — large type,
            low chroma, no animation that pulls attention.
          </p>
        </div>
      </header>

      {courses.length === 0 ? (
        <EmptyState
          mascot="lost"
          title="No courses yet"
          description="Lecture Live needs a course context. Create one first."
          bordered
          action={{ label: "Create a course", href: "/professor/courses" }}
        />
      ) : active.length > 0 ? (
        <section aria-labelledby="active-label">
          <p
            id="active-label"
            className="text-[11px] font-bold uppercase tracking-[0.12em] text-momentum-deep mb-3"
          >
            Live now ({active.length})
          </p>
          <ul className="space-y-3">
            {active.map((l) => {
              const course = courseById.get(l.courseId);
              return (
                <li key={l.id}>
                  <Link
                    href={`/professor/courses/${l.courseId}/lecture/live`}
                    className="group flex items-center gap-4 rounded-card border border-momentum/30 bg-momentum-soft p-5 shadow-depth-1 hover:shadow-depth-2 transition-shadow ease-snap"
                  >
                    <span className="relative flex h-3 w-3">
                      <span className="absolute inset-0 rounded-pill bg-destructive opacity-75 animate-ping" />
                      <span className="relative inline-flex h-3 w-3 rounded-pill bg-destructive" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-momentum-deep">
                        {course?.code} · live
                      </p>
                      <p className="mt-0.5 text-base font-bold text-ink-strong">{course?.title}</p>
                      <p className="text-[11px] text-ink-muted">
                        Started {format(l.startedAt, "HH:mm · MMM d")}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-pill brand-gradient text-white px-4 py-2 text-[12px] font-semibold shadow-depth-1">
                      Open podium <ArrowRight className="h-3 w-3" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="start-label">
        <p
          id="start-label"
          className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted mb-3"
        >
          Start a lecture
        </p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <li key={c.id}>
              <Link
                href={`/professor/courses/${c.id}/lecture/live`}
                className={cn(
                  "group block rounded-card border border-border bg-card p-5 shadow-depth-1",
                  "hover:shadow-depth-2 transition-shadow ease-snap",
                )}
              >
                <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
                  <Radio className="h-3 w-3 text-thinking" />
                  {c.code}
                </p>
                <p className="mt-1 text-base font-bold text-ink-strong tracking-tight">{c.title}</p>
                <p className="mt-3 inline-flex items-center gap-1 text-[12px] font-semibold text-thinking group-hover:translate-x-0.5 transition-transform">
                  Open podium <ArrowRight className="h-3 w-3" />
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {recent.length > 0 && (
        <section aria-labelledby="recent-label">
          <p
            id="recent-label"
            className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted mb-3"
          >
            Recent ({recent.length})
          </p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recent.map((l) => {
              const course = courseById.get(l.courseId);
              const dur =
                l.endedAt && l.startedAt
                  ? Math.round((l.endedAt.getTime() - l.startedAt.getTime()) / 60000)
                  : null;
              return (
                <li key={l.id}>
                  <Link
                    href={`/professor/courses/${l.courseId}/lecture/live`}
                    className="group flex items-center gap-3 rounded-tile border border-border bg-card p-4 hover:shadow-depth-1 transition-shadow ease-snap"
                  >
                    <Calendar className="h-4 w-4 text-ink-muted shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted truncate">
                        {course?.code} · {format(l.startedAt, "MMM d")}
                      </p>
                      <p className="text-sm font-medium text-ink-strong truncate">{course?.title}</p>
                    </div>
                    {dur !== null && (
                      <Badge
                        variant="outline"
                        className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-border bg-card text-ink-muted"
                      >
                        {dur}m
                      </Badge>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="text-[11px] text-ink-subtle leading-relaxed flex items-start gap-2 pt-3 border-t border-border">
        <BookOpen className="h-3 w-3 mt-0.5 shrink-0" />
        Whisper cards live for 60 seconds before fading. Atlas only fires
        them on strong signals — quiet rooms get no whispers.
      </p>
    </div>
  );
}
