import { EmptyState } from "@/components/layout/empty-state";

/** UX Wave 6 — Peer matching has no candidates yet. */
export function NoPeers() {
  return (
    <EmptyState
      mascot="thinking"
      title="No peers yet"
      description="Atlas pairs you with classmates as you progress. Check back after a few sessions and I'll have suggestions."
      compact
    />
  );
}
