import { EmptyState } from "@/components/layout/empty-state";

/** UX Wave 6 — Inbox is clean. */
export function NoNudges() {
  return (
    <EmptyState
      mascot="waving"
      title="Inbox is empty"
      description="When Atlas spots something worth your attention, it'll land here. No fake notifications."
      compact
    />
  );
}
