"use client";

import { StreamingText } from "@/components/streaming/StreamingText";

/**
 * UX Wave 7 — Streamed reasoning line.
 *
 * Wraps W1's StreamingText to give every activity row a typewritten
 * reveal. The first time an activity appears in the panel, the
 * summary types in; on subsequent renders (no new id) it stays
 * static — the StreamingText is keyed by the row id so React only
 * re-mounts when truly new content lands.
 */
export function MindReasonStream({
  id,
  text,
}: {
  id: string;
  text: string;
}) {
  return <StreamingText key={id} text={text} cps={36} caret={false} />;
}
