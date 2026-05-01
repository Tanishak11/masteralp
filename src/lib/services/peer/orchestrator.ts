/**
 * Phase 19 — peer-session orchestrator.
 *
 * In-process pub/sub for SSE streams. Mirrors Phase 14's lecture
 * orchestrator: per-sessionId Set<{enqueue}> of subscribers; emits
 * typed events that the SSE handler serializes to `data:` lines.
 *
 * V1 is single-process. Multi-process deployments need to swap the
 * in-memory map for Redis pubsub — same public API.
 */

import type { PeerOrchestratorEvent, TranscriptMessage } from "@/lib/types/peer";

interface Subscriber {
  enqueue: (event: PeerOrchestratorEvent) => void;
}

// sessionId → set of live subscribers.
const channels = new Map<string, Set<Subscriber>>();

export function subscribe(sessionId: string, sub: Subscriber): () => void {
  let set = channels.get(sessionId);
  if (!set) {
    set = new Set();
    channels.set(sessionId, set);
  }
  set.add(sub);
  return () => {
    set!.delete(sub);
    if (set!.size === 0) channels.delete(sessionId);
  };
}

export function publish(sessionId: string, event: PeerOrchestratorEvent): void {
  const set = channels.get(sessionId);
  if (!set) return;
  for (const sub of set) {
    try {
      sub.enqueue(event);
    } catch {
      // Subscriber went away; cleanup happens on its own unsubscribe.
    }
  }
}

export function publishMessage(
  sessionId: string,
  message: TranscriptMessage,
): void {
  publish(sessionId, { type: "message", message });
}

export function subscriberCount(sessionId: string): number {
  return channels.get(sessionId)?.size ?? 0;
}

/** For tests only — clear all channels. */
export function _resetOrchestratorForTest(): void {
  channels.clear();
}
