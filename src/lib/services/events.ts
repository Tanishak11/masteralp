import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { LearningEventType } from "@/generated/prisma/enums";
import { publishEvent, publishEvents } from "./event-bus";
import { directorTick } from "@/lib/agents/director/tick";

interface LogEventParams {
  type: LearningEventType;
  userId: string;
  organizationId?: string;
  courseId?: string;
  assessmentId?: string;
  conceptId?: string;
  topicId?: string;
  payload?: Record<string, unknown>;
}

function toEventBusPayload(params: LogEventParams) {
  return {
    type: params.type,
    userId: params.userId,
    organizationId: params.organizationId,
    courseId: params.courseId,
    assessmentId: params.assessmentId,
    conceptId: params.conceptId,
    topicId: params.topicId,
    payload: params.payload,
    timestamp: new Date().toISOString(),
  };
}

export async function logEvent(params: LogEventParams) {
  let createdEventId: string | null = null;
  try {
    const [dbResult] = await Promise.allSettled([
      db.learningEvent.create({
        data: {
          type: params.type,
          userId: params.userId,
          organizationId: params.organizationId,
          courseId: params.courseId,
          assessmentId: params.assessmentId,
          conceptId: params.conceptId,
          topicId: params.topicId,
          payload: params.payload
            ? JSON.parse(JSON.stringify(params.payload))
            : undefined,
        },
      }),
      publishEvent(toEventBusPayload(params)),
    ]);

    if (dbResult.status === "rejected") {
      logger.error("Failed to log learning event to DB", { error: dbResult.reason instanceof Error ? dbResult.reason.message : String(dbResult.reason) });
    } else {
      createdEventId = dbResult.value.id;
    }
  } catch (err) {
    logger.error("Failed to log learning event", { error: err instanceof Error ? err.message : String(err) });
  }

  // Fire-and-forget Director tick (Phase 1). The tick decides whether the
  // event triggers a replan or just an incremental working-memory update.
  // Never await — a slow tick must not slow down the upstream write.
  void directorTick({
    studentId: params.userId,
    courseId: params.courseId ?? null,
    eventId: createdEventId,
    eventType: params.type,
    payload: params.payload,
  });
}

/**
 * Fire-and-forget instrumentation helper for material reads. Used by the
 * material detail/explore pages and the explanation generator so the
 * professor engagement dashboard can surface "which materials are students
 * actually opening" without changing every call site to wrap logEvent().
 *
 * Always void-returning so callers can drop it inline. Errors are already
 * swallowed inside logEvent.
 */
export function trackMaterialView(args: {
  userId: string;
  materialId: string;
  chunkId?: string;
  courseId?: string;
  source?: "library" | "study-plan" | "explanation" | "session";
}): void {
  void logEvent({
    type: "MATERIAL_VIEWED",
    userId: args.userId,
    courseId: args.courseId,
    payload: {
      materialId: args.materialId,
      chunkId: args.chunkId,
      source: args.source ?? "library",
    },
  });
}

export function trackExplanationView(args: {
  userId: string;
  conceptId?: string;
  courseId?: string;
  topicId?: string;
  source?: "study-plan" | "session" | "review" | "practice";
}): void {
  void logEvent({
    type: "EXPLANATION_VIEWED",
    userId: args.userId,
    courseId: args.courseId,
    conceptId: args.conceptId,
    topicId: args.topicId,
    payload: {
      source: args.source ?? "study-plan",
    },
  });
}

/**
 * Phase 26 — fire the audit row when the Verifier flagged an upstream
 * output and the verify-and-retry loop exhausted its retries. The
 * professor review queue surfaces these alongside other items needing
 * human attention.
 */
export function trackVerifierFlagged(args: {
  userId: string;
  courseId?: string;
  conceptId?: string;
  targetType: "StrategicPlan" | "QuestionCandidate" | "DiagnosticianInference";
  targetId?: string;
  reason: string;
  confidence: number;
}): void {
  void logEvent({
    type: "VERIFIER_FLAGGED",
    userId: args.userId,
    courseId: args.courseId,
    conceptId: args.conceptId,
    payload: {
      targetType: args.targetType,
      targetId: args.targetId,
      reason: args.reason.slice(0, 280),
      confidence: args.confidence,
    },
  });
}

export async function logEvents(events: LogEventParams[]) {
  try {
    const [dbResult] = await Promise.allSettled([
      db.learningEvent.createMany({
        data: events.map((e) => ({
          type: e.type,
          userId: e.userId,
          organizationId: e.organizationId,
          courseId: e.courseId,
          assessmentId: e.assessmentId,
          conceptId: e.conceptId,
          topicId: e.topicId,
          payload: e.payload
            ? JSON.parse(JSON.stringify(e.payload))
            : undefined,
        })),
      }),
      publishEvents(events.map(toEventBusPayload)),
    ]);

    if (dbResult.status === "rejected") {
      logger.error("Failed to batch log learning events to DB", { error: dbResult.reason instanceof Error ? dbResult.reason.message : String(dbResult.reason) });
    }
  } catch (err) {
    logger.error("Failed to batch log learning events", { error: err instanceof Error ? err.message : String(err) });
  }
}
