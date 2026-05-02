import type { HorizonItem } from "@/lib/types/path";

/**
 * HorizonStrip — the week-ahead plan, plan §3 Part 3.
 *
 * "A single thin strip, mostly whitespace:
 *
 *      Tomorrow      Implicit differentiation        20 min
 *      Friday        Midterm review · Ch. 2-4        45 min
 *      Next week     Integration warm-up             —
 *
 * Days, not dates. No completion bars (they imply judgment). Greyed-out
 * future days. Tap any line to 'see why' — opens the same Reasoning
 * Drawer, scoped to that day."
 *
 * For P6 MVP the rows are read-only — the per-day Reasoning Drawer
 * scoping lands in P14 alongside the Strategist plan integration.
 *
 * Server component. Returns null when there's no horizon to show
 * (cold-start / empty syllabus).
 */
export function HorizonStrip({ items }: { items: HorizonItem[] }) {
  if (items.length === 0) return null;

  return (
    <section
      aria-labelledby="path-horizon-title"
      className="mx-auto w-full max-w-2xl px-4"
    >
      <h2
        id="path-horizon-title"
        className="
          mb-3 text-[11px] font-medium uppercase tracking-[0.18em]
          text-muted-foreground
        "
      >
        On your horizon
      </h2>
      <ul className="flex flex-col divide-y divide-border/50">
        {items.map((item, i) => (
          <li
            key={`${item.whenLabel}-${i}`}
            className="
              grid grid-cols-[5.5rem_1fr_auto] items-baseline gap-x-4 py-3
              text-sm
            "
          >
            <span className="text-muted-foreground">{item.whenLabel}</span>
            <span
              className={`text-foreground ${kindAccentClass(item.kind)}`}
              title={item.title}
            >
              {item.title}
            </span>
            <span className="tabular-nums text-muted-foreground/80">
              {item.estimatedMinutes != null
                ? `${item.estimatedMinutes} min`
                : "—"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function kindAccentClass(kind: HorizonItem["kind"]): string {
  // Subtle: only exam-class items get a slight emphasis. Everything
  // else stays at standard foreground weight.
  if (kind === "exam" || kind === "quiz") return "font-medium";
  return "";
}
