/**
 * UX Wave 1 — first-paint skeleton for the session player.
 */
export function SessionPlayerSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="h-2 flex-1 rounded-pill bg-muted/60" />
        <div className="h-3 w-16 rounded-pill bg-muted/50" />
      </div>
      <div className="rounded-pebble border border-border bg-card p-8 shadow-depth-2 masteralp-shimmer">
        <div className="h-3 w-24 rounded-pill bg-muted/70" />
        <div className="mt-4 h-6 w-full rounded-pill bg-muted" />
        <div className="mt-2 h-6 w-5/6 rounded-pill bg-muted" />
        <div className="mt-8 grid gap-3 md:grid-cols-2">
          <div className="h-14 rounded-card bg-muted/60" />
          <div className="h-14 rounded-card bg-muted/60" />
          <div className="h-14 rounded-card bg-muted/60" />
          <div className="h-14 rounded-card bg-muted/60" />
        </div>
      </div>
    </div>
  );
}
