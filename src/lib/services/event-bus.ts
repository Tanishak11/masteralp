/**
 * Pluggable event bus for broadcasting LearningEvents to external systems.
 *
 * When PUBSUB_TOPIC is set (GCP Pub/Sub), events are published asynchronously
 * alongside the DB write. If the env var is absent, this is a no-op.
 *
 * The bus is fire-and-forget — failures log but never block the request.
 */

import { logger } from "@/lib/logger";

interface EventPayload {
  type: string;
  userId: string;
  organizationId?: string;
  courseId?: string;
  assessmentId?: string;
  conceptId?: string;
  topicId?: string;
  payload?: Record<string, unknown>;
  timestamp: string;
}

type Publisher = (events: EventPayload[]) => Promise<void>;

let _publisher: Publisher | null = null;
let _initPromise: Promise<void> | null = null;

function initPublisher(): Promise<void> {
  if (_initPromise) return _initPromise;

  _initPromise = (async () => {
    const topic = process.env.PUBSUB_TOPIC;
    if (!topic) return;

    try {
      // Dynamic import gated by PUBSUB_TOPIC env. The `@vite-ignore` keeps
      // Vitest/Vite's import-analysis from trying to resolve the package at
      // transform time — production runtime hits this branch only when the
      // package is actually installed (Cloud Run image), and the catch block
      // below covers the missing-package case in tests / local dev.
      const pkg = "@google-cloud/pubsub";
      const { PubSub } = await import(/* @vite-ignore */ pkg);
      const pubsub = new PubSub();
      const topicRef = pubsub.topic(topic, { batching: { maxMessages: 100, maxMilliseconds: 100 } });

      _publisher = async (events) => {
        const messages = events.map((e) => ({
          data: Buffer.from(JSON.stringify(e)),
          attributes: { type: e.type, userId: e.userId },
        }));
        await Promise.all(messages.map((m) => topicRef.publishMessage(m)));
      };
    } catch {
      logger.warn("@google-cloud/pubsub not available, events will only be stored in DB", { component: "event-bus" });
    }
  })();

  return _initPromise;
}

export async function publishEvents(events: EventPayload[]): Promise<void> {
  await initPublisher();
  if (!_publisher || events.length === 0) return;

  try {
    await _publisher(events);
  } catch (err) {
    logger.error("Failed to publish events", { component: "event-bus", error: err instanceof Error ? err.message : String(err) });
  }
}

export async function publishEvent(event: EventPayload): Promise<void> {
  return publishEvents([event]);
}
