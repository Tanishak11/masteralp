import { EmptyState } from "@/components/layout/empty-state";

/** UX Wave 6 — Nothing left for today. */
export function NoMissions({ pathHref }: { pathHref?: string }) {
  return (
    <EmptyState
      mascot="celebrating"
      title="All caught up"
      description="Atlas is waiting for tomorrow's signal. Take a breather — you earned it."
      action={pathHref ? { label: "Explore the mountain", href: pathHref } : undefined}
    />
  );
}
