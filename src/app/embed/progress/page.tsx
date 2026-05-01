import { db } from "@/lib/db";
import { Mountain } from "lucide-react";

/**
 * UX Wave 8 — Public progress card embed.
 *
 * Tiny progress chip showing concept-mastery on a single course for a
 * single student (by handle). Honors the user's visibility preference;
 * `private` returns a generic "this user doesn't share progress" card.
 *
 * Usage: `<iframe src="https://atlas.edu/embed/progress?handle=<h>&courseCode=<c>" />`
 */

export const dynamic = "force-dynamic";

export default async function ProgressEmbedPage({
  searchParams,
}: {
  searchParams: Promise<{ handle?: string; courseCode?: string }>;
}) {
  const { handle, courseCode } = await searchParams;
  if (!handle || !courseCode) return <Hidden />;

  const user = await db.user
    .findUnique({
      where: { handle },
      select: {
        id: true,
        name: true,
        preferences: true,
        enrollments: {
          where: { course: { code: courseCode } },
          select: {
            course: { select: { id: true, code: true, title: true } },
          },
        },
      },
    })
    .catch(() => null);

  if (!user || user.enrollments.length === 0) return <Hidden />;

  // Visibility check via preferences JSON.
  const visibility =
    (user.preferences as Record<string, unknown> | null)?.["privacy"] &&
    typeof (user.preferences as Record<string, unknown>).privacy === "object"
      ? (((user.preferences as Record<string, unknown>).privacy as Record<string, unknown>).visibility as Record<string, string> | undefined)
      : undefined;
  if (visibility?.profile === "private") return <Hidden />;

  const enrollment = user.enrollments[0]!;
  const masteryRows = await db.conceptMastery
    .findMany({
      where: { studentId: user.id, courseId: enrollment.course.id },
      select: { score: true },
    })
    .catch(() => []);

  const total = masteryRows.length || 1;
  const mastered = masteryRows.filter((m) => m.score >= 0.85).length;
  const pct = Math.round((mastered / total) * 100);

  return (
    <div className="p-3 max-w-md">
      <article className="rounded-pebble border border-border bg-surface-elevated p-5 shadow-depth-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-tile bg-progress-soft text-progress-deep">
            <Mountain className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
              {enrollment.course.code} · {user.name}
            </p>
            <h2 className="text-sm font-bold text-ink-strong leading-tight truncate">
              {enrollment.course.title}
            </h2>
          </div>
        </div>
        <div className="mt-4">
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-bold text-ink-strong">{pct}%</span>
            <span className="text-xs text-ink-muted">mastered</span>
          </div>
          <div className="mt-1 h-1.5 rounded-pill bg-ink-subtle/20 overflow-hidden">
            <div
              className="h-full bg-progress transition-all"
              style={{ width: `${pct}%` }}
              aria-label={`${pct}% mastered`}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-ink-subtle">
            {mastered} of {total} concepts at mastery threshold
          </p>
        </div>
        <a
          href={`/u/${handle}`}
          target="_top"
          className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-momentum-deep hover:underline"
        >
          See full portfolio →
        </a>
      </article>
    </div>
  );
}

function Hidden() {
  return (
    <div className="p-3 max-w-md">
      <article className="rounded-pebble border border-dashed border-border bg-surface-canvas p-5 text-center">
        <p className="text-sm text-ink-muted">Progress not public.</p>
      </article>
    </div>
  );
}
