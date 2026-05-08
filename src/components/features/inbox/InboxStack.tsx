import { InboxCard, type NudgeShape } from "./InboxCard";

/**
 * UX Wave 2 — time-grouped inbox stack.
 *
 * Renders Atlas Pings as three time buckets: Today / Yesterday / Earlier
 * this week. Each bucket is a labeled section with the cards inside.
 * Empty buckets are omitted.
 */

export type InboxItem = NudgeShape & {
  scheduledAt: Date;
};

export function InboxStack({ items }: { items: InboxItem[] }) {
  const groups = bucket(items);
  return (
    <div className="space-y-7">
      {groups.map((g) =>
        g.items.length === 0 ? null : (
          <section key={g.label} aria-labelledby={`bucket-${g.label}`}>
            <p
              id={`bucket-${g.label}`}
              className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted mb-3"
            >
              {g.label}
              <span className="ml-2 font-mono text-ink-subtle">{g.items.length}</span>
            </p>
            <ul className="space-y-3">
              {g.items.map((it) => (
                <InboxCard key={it.id} nudge={it} />
              ))}
            </ul>
          </section>
        ),
      )}
    </div>
  );
}

function bucket(items: InboxItem[]) {
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setDate(startOfYesterday.getDate() - 1);
  const startOfWeek = new Date(startOfToday);
  startOfWeek.setDate(startOfToday.getDate() - 6);

  const today: InboxItem[] = [];
  const yesterday: InboxItem[] = [];
  const earlier: InboxItem[] = [];

  for (const it of items) {
    const t = it.scheduledAt.getTime();
    if (t >= startOfToday.getTime()) today.push(it);
    else if (t >= startOfYesterday.getTime()) yesterday.push(it);
    else if (t >= startOfWeek.getTime()) earlier.push(it);
    else earlier.push(it);
  }
  return [
    { label: "Today",            items: today },
    { label: "Yesterday",        items: yesterday },
    { label: "Earlier this week", items: earlier },
  ];
}
