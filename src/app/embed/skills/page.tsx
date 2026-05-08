import { db } from "@/lib/db";
import { Sparkles } from "lucide-react";

/**
 * UX Wave 8 — Skills-snapshot embed.
 *
 * Shows a count + top-5 universal concepts a user has touched. We
 * deliberately do NOT render the full constellation — too heavy for
 * an iframe, and the marketing page on /u/[handle] is the right
 * destination for that.
 *
 * Usage: `<iframe src="https://atlas.edu/embed/skills?handle=<h>" />`
 */

export const dynamic = "force-dynamic";

export default async function SkillsEmbedPage({
  searchParams,
}: {
  searchParams: Promise<{ handle?: string }>;
}) {
  const { handle } = await searchParams;
  if (!handle) return <Hidden />;

  const user = await db.user
    .findUnique({
      where: { handle },
      select: { id: true, name: true, preferences: true },
    })
    .catch(() => null);

  if (!user) return <Hidden />;
  const visibility =
    (user.preferences as Record<string, unknown> | null)?.["privacy"] &&
    typeof (user.preferences as Record<string, unknown>).privacy === "object"
      ? (((user.preferences as Record<string, unknown>).privacy as Record<string, unknown>).visibility as Record<string, string> | undefined)
      : undefined;
  if (visibility?.profile === "private") return <Hidden />;

  const states = await db.universalKnowledgeState
    .findMany({
      where: { studentId: user.id },
      orderBy: { pKnown: "desc" },
      take: 5,
      select: {
        pKnown: true,
        recencyDays: true,
        universalConcept: { select: { name: true, slug: true } },
      },
    })
    .catch(() => []);

  return (
    <div className="p-3 max-w-md">
      <article className="rounded-pebble border border-border bg-surface-elevated p-5 shadow-depth-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-tile bg-thinking-soft text-thinking">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
              {user.name} · Top skills
            </p>
            <h2 className="text-sm font-bold text-ink-strong leading-tight">
              {states.length === 0 ? "No constellation yet" : `${states.length} stars`}
            </h2>
          </div>
        </div>
        {states.length > 0 ? (
          <ul className="mt-4 space-y-1.5">
            {states.map((s) => (
              <li
                key={s.universalConcept.slug}
                className="flex items-center justify-between rounded-tile border border-border bg-surface-canvas px-3 py-1.5"
              >
                <span className="text-xs text-ink-strong truncate">{s.universalConcept.name}</span>
                <span className="text-[10px] font-bold text-progress-deep">
                  {Math.round(s.pKnown * 100)}%
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-xs text-ink-muted">
            Stars appear here as the student covers material across courses.
          </p>
        )}
        <a
          href={`/u/${handle}`}
          target="_top"
          className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-momentum-deep hover:underline"
        >
          Open the constellation →
        </a>
      </article>
    </div>
  );
}

function Hidden() {
  return (
    <div className="p-3 max-w-md">
      <article className="rounded-pebble border border-dashed border-border bg-surface-canvas p-5 text-center">
        <p className="text-sm text-ink-muted">Skills not public.</p>
      </article>
    </div>
  );
}
