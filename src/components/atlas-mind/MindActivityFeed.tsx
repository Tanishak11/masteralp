"use client";

import { MindAgentBadge } from "./MindAgentBadge";
import { MindReasonStream } from "./MindReasonStream";
import { formatRelative } from "@/lib/i18n/format";
import type { MindActivity } from "@/lib/services/atlas-mind/activity-stream";

/**
 * UX Wave 7 — Activity feed list.
 *
 * Renders the in-memory activity stream in oldest-at-bottom order so
 * new arrivals slide in from the bottom (matching the "live tail"
 * mental model). Honors a max-rows cap so memory doesn't grow
 * unbounded during a long session.
 */

const MAX_ROWS = 50;

export function MindActivityFeed({ items }: { items: MindActivity[] }) {
  const display = items.slice(-MAX_ROWS);
  return (
    <ul className="space-y-2.5">
      {display.length === 0 && (
        <li className="text-xs text-ink-muted text-center py-6">
          Atlas is quiet right now. Activity appears here in real time.
        </li>
      )}
      {display.map((item) => (
        <li
          key={item.id}
          className="rounded-tile border border-border bg-surface-canvas px-3 py-2.5 animate-in-fade"
        >
          <div className="flex items-center justify-between gap-2">
            <MindAgentBadge agentId={item.agentId} />
            <span className="text-[10px] text-ink-subtle">{formatRelative(item.ts)}</span>
          </div>
          <p className="mt-1.5 text-sm text-ink leading-snug">
            <MindReasonStream id={item.id} text={item.summary} />
          </p>
        </li>
      ))}
    </ul>
  );
}
