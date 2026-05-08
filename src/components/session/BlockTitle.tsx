import type { JourneyBlock } from "@/lib/types/path";

import { BLOCK_LABELS } from "@/lib/services/session-journey";

/**
 * BlockTitle — small-caps corner label inside the SessionStage.
 *
 * Plan §4: "Each block has a subtle title in the corner (small caps,
 * 12px, low-opacity) so the student knows where they are without it
 * being loud."
 *
 * Server component. Sits in the top-left or top-right of SessionStage
 * — the parent decides positioning.
 */
export function BlockTitle({ kind }: { kind: JourneyBlock["kind"] }) {
  return (
    <p
      className="
        text-[12px] font-medium uppercase tracking-[0.18em]
        text-muted-foreground/70
      "
      aria-label={`Block: ${BLOCK_LABELS[kind]}`}
    >
      {BLOCK_LABELS[kind]}
    </p>
  );
}
