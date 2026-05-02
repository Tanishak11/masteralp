import type { ConceptChip } from "@/lib/types/path";

/**
 * ConceptThreading — top context strip on the SessionStage.
 *
 * Plan §4: "Currently: Chain rule  ←  prereq: Composition (✓)  ←
 * prereq: Power rule (✓). Tap → opens Knowledge Map centered on
 * current concept."
 *
 * Reads as a tiny chain of arrows. Mastered prereqs get a ✓; in-progress
 * stays plain; unstarted gets the "○" hollow marker.
 *
 * Server component. The "tap → Map" behavior wraps the whole strip in
 * an anchor link to /map?concept=… (deep-link focus lands in P24).
 */
export function ConceptThreading({
  current,
  prerequisites,
  href,
}: {
  current: { conceptName: string };
  prerequisites: ConceptChip[];
  /** Where the strip routes to on tap (e.g., /map?concept=...). */
  href?: string;
}) {
  const inner = (
    <div
      className="
        flex flex-wrap items-baseline gap-x-1.5 gap-y-1
        text-[12px] uppercase tracking-[0.16em] text-muted-foreground/80
      "
    >
      <span>currently:</span>
      <span className="font-medium normal-case tracking-normal text-foreground">
        {current.conceptName}
      </span>
      {prerequisites.length > 0 ? (
        <>
          {prerequisites.map((p, i) => (
            <span key={p.conceptId} className="flex items-baseline gap-1">
              <span aria-hidden="true">←</span>
              <span className="lowercase">prereq:</span>
              <span className="normal-case tracking-normal text-foreground/80">
                {p.conceptName}
              </span>
              <span aria-hidden="true" className="text-foreground/60">
                {p.masteryState === "mastered"
                  ? "(✓)"
                  : p.masteryState === "unstarted"
                    ? "(○)"
                    : "(◐)"}
              </span>
              {i < prerequisites.length - 1 ? null : null}
            </span>
          ))}
        </>
      ) : null}
    </div>
  );
  if (!href) return inner;
  return (
    <a
      href={href}
      className="
        inline-block transition-colors duration-150
        hover:[&_*]:text-foreground
        focus-visible:outline-none focus-visible:underline focus-visible:underline-offset-4
      "
      aria-label={`Open Knowledge Map centered on ${current.conceptName}`}
    >
      {inner}
    </a>
  );
}
