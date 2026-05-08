/**
 * UX Wave 1 — first-paint skeleton for the Inbox stack.
 */
export function InboxListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <ul className="space-y-2">
      {Array.from({ length: count }).map((_, i) => (
        <li
          key={i}
          className="flex items-center gap-4 rounded-card border border-border bg-card p-4 masteralp-shimmer"
        >
          <div className="h-10 w-10 rounded-pill bg-muted" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-3/5 rounded-pill bg-muted" />
            <div className="h-3 w-2/5 rounded-pill bg-muted/70" />
          </div>
          <div className="h-8 w-24 rounded-pill bg-muted/70" />
        </li>
      ))}
    </ul>
  );
}
