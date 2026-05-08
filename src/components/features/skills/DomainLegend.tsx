/**
 * UX Wave 3 — domain + recency legend for the constellation.
 *
 * Pure presentational. Renders two strips:
 *   - Mastery: faint → bright (pKnown range)
 *   - Recency: warm orange (today) → cool (30d+)
 *   - Per-domain bullets when supplied
 */

type Props = {
  domains?: string[];
};

export function DomainLegend({ domains = [] }: Props) {
  return (
    <div className="rounded-card border border-border bg-card p-4 shadow-depth-1 space-y-4">
      <Strip title="Mastery">
        <div className="h-2 rounded-pill" style={{ background: "linear-gradient(to right, oklch(0.78 0.20 65 / 0.40), oklch(0.78 0.20 140 / 0.95))" }} />
        <Labels left="Learning" right="Mastered" />
      </Strip>
      <Strip title="Recency">
        <div className="h-2 rounded-pill" style={{ background: "linear-gradient(to right, oklch(0.78 0.20 115 / 0.95), oklch(0.78 0.20 35 / 0.95))" }} />
        <Labels left="30d ago" right="Today" />
      </Strip>
      {domains.length > 0 && (
        <Strip title="Domains">
          <div className="flex flex-wrap gap-1.5">
            {domains.slice(0, 12).map((d) => (
              <span
                key={d}
                className="inline-flex items-center gap-1.5 rounded-pill bg-secondary px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-ink-muted"
              >
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ background: `oklch(0.78 0.20 ${(hash(d) % 270) + 30})` }}
                />
                {d}
              </span>
            ))}
          </div>
        </Strip>
      )}
    </div>
  );
}

function Strip({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{title}</p>
      {children}
    </div>
  );
}

function Labels({ left, right }: { left: string; right: string }) {
  return (
    <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-ink-subtle font-bold">
      <span>{left}</span>
      <span>{right}</span>
    </div>
  );
}

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
