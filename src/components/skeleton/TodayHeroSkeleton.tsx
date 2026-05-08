/**
 * UX Wave 1 — first-paint skeleton for the Today hero.
 *
 * Mirrors the rough shape of `<TodayHero>` so the layout doesn't shift
 * when real data arrives. Uses `.masteralp-shimmer` for the warm shimmer.
 */
export function TodayHeroSkeleton() {
  return (
    <div className="rounded-pebble border border-border bg-card p-8 shadow-depth-2 masteralp-shimmer">
      <div className="space-y-3">
        <div className="h-3 w-32 rounded-pill bg-muted/70" />
        <div className="h-9 w-3/4 rounded-pill bg-muted" />
        <div className="h-4 w-2/3 rounded-pill bg-muted/70" />
      </div>
      <div className="mt-8 flex flex-wrap gap-3">
        <div className="h-12 w-44 rounded-pill bg-muted" />
        <div className="h-12 w-28 rounded-pill bg-muted/70" />
        <div className="h-12 w-20 rounded-pill bg-muted/60" />
      </div>
    </div>
  );
}
