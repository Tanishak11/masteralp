/**
 * UX Wave 1 — first-paint skeleton for the Path / Mountain page.
 */
export function PathPageSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {Array.from({ length: 7 }).map((_, i) => (
          <div
            key={i}
            className="h-12 flex-1 min-w-[60px] rounded-card bg-muted/60 masteralp-shimmer"
          />
        ))}
      </div>
      <div className="rounded-pebble bg-muted/40 h-[420px] masteralp-shimmer" />
      <div className="grid gap-3 md:grid-cols-3">
        <div className="h-20 rounded-card bg-muted/50" />
        <div className="h-20 rounded-card bg-muted/50" />
        <div className="h-20 rounded-card bg-muted/50" />
      </div>
    </div>
  );
}
