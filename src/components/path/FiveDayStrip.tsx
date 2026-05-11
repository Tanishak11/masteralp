import type { PlanView } from "@/lib/types/path";

/**
 * FiveDayStrip — V3, the rolling 1–5 day plan rendered as a quiet
 * vertical strip below the PathHero.
 *
 * Hidden entirely when there's only today on the plan (V2-fallback
 * shape, or no Strategist contribution this refresh). The strip's
 * job is to answer "how does the next handful of days build toward
 * what's coming up", so a single-day plan would just duplicate the
 * hero's headline.
 *
 * Styling mirrors `HorizonStrip` so the two sections feel like the
 * same surface — both are quiet, day-anchored, list-shaped reminders.
 * Server component; no interactivity.
 *
 * Banned-token guarantee: `dayLabel` + `focus` are lint-checked at
 * write time by `runCouncilSession.findBannedTokenLeak`, so this
 * component renders them verbatim with no additional sanitization.
 */
export function FiveDayStrip({ plan }: { plan: PlanView | null }) {
  if (!plan || plan.days.length <= 1) return null;

  return (
    <section
      aria-labelledby="path-plan-title"
      className="mx-auto w-full max-w-2xl px-4"
    >
      <h2
        id="path-plan-title"
        className="
          mb-3 text-[11px] font-medium uppercase tracking-[0.18em]
          text-muted-foreground
        "
      >
        Your plan
      </h2>
      {plan.capstoneEvent ? (
        <p className="mb-3 text-xs text-muted-foreground/80">
          Building toward: {plan.capstoneEvent}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-border/50">
        {plan.days.map((d, i) => (
          <li
            key={`${d.dayLabel}-${i}`}
            className="
              grid grid-cols-[5.5rem_1fr_auto] items-baseline gap-x-4 py-3
              text-sm
            "
          >
            <span className="text-muted-foreground">{d.dayLabel}</span>
            <span className="text-foreground" title={d.focus}>
              {d.focus}
            </span>
            <span className="text-xs text-muted-foreground/80 tabular-nums">
              {d.estimatedMinutes} min
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
