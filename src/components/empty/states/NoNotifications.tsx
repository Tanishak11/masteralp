import { EmptyState } from "@/components/layout/empty-state";

/** UX Wave 6 — Notification center is quiet. */
export function NoNotifications() {
  return (
    <EmptyState
      mascot="focused"
      title="No notifications"
      description="When Atlas needs you, the bell will glow. Until then, the silence is intentional."
      compact
      bordered
    />
  );
}
