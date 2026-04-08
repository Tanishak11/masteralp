import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { LearningEventType } from "@/generated/prisma/enums";
import { publishEvent, publishEvents } from "./event-bus";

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
    }
  } catch (err) {
    logger.error("Failed to log learning event", { error: err instanceof Error ? err.message : String(err) });
  }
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
