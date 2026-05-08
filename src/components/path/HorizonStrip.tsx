import type { HorizonItem } from "@/lib/types/path";

/**
 * HorizonStrip — the week-ahead plan, plan §3 Part 3.
 *
 * Days, not dates. No completion bars (they imply judgment). Pulls
 * upcoming lectures + deadlines from `buildHorizon` (in path-view-model)
 * which merges `SyllabusLesson` and `SyllabusKeyDate`.
 *
 * Renders an inline empty-state when nothing is on the horizon — the
 * Path tab keeps the section frame so the layout doesn't collapse.
 *
 * Server component.
 */
export function HorizonStrip({ items }: { items: HorizonItem[] }) {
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
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground/80">
          Nothing scheduled in the next two weeks. Quiet stretch — good time
          to lock something in.
        </p>
      ) : (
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
      )}
    </section>
  );
}

function kindAccentClass(kind: HorizonItem["kind"]): string {
  // Subtle: only exam-class items get a slight emphasis. Everything
  // else stays at standard foreground weight.
  if (kind === "exam" || kind === "quiz") return "font-medium";
  return "";
}
