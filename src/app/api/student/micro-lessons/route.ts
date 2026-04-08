import { logger } from "@/lib/logger";
import {
  generateMicroLesson,
  saveMicroLesson,
  getPersonalizedMicroLessons,
  recordMicroLessonView,
} from "@/lib/services/micro-lessons";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId");

  if (!courseId) {
    return NextResponse.json(
      { error: "courseId is required" },
      { status: 400 }
    );
  }

  try {
    const lessons = await getPersonalizedMicroLessons(
      userId,
      courseId,
      5
    );
    return NextResponse.json(lessons);
  } catch (err) {
    logger.error("Failed to get micro-lessons", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to load micro-lessons" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();
  const { courseId, topicName, lessonType, missedQuestion, weaknessNote } =
    body;

  if (!courseId || !topicName) {
    return NextResponse.json(
      { error: "courseId and topicName are required" },
      { status: 400 }
    );
  }

  try {
    const content = await generateMicroLesson(
      userId,
      courseId,
      topicName,
      lessonType ?? "CONCEPT_BREAKDOWN",
      { missedQuestion, weaknessNote }
    );

    const lesson = await saveMicroLesson(
      courseId,
      topicName,
      content,
      userId
    );

    return NextResponse.json({ lesson, content });
  } catch (err) {
    logger.error("Failed to generate micro-lesson", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to generate micro-lesson" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();
  const { lessonId, reaction, action, timeSpentSecs } = body;

  if (!lessonId) {
    return NextResponse.json(
      { error: "lessonId is required" },
      { status: 400 }
    );
  }

  try {
    const view = await recordMicroLessonView(
      lessonId,
      userId,
      reaction,
      action,
      timeSpentSecs
    );
    return NextResponse.json(view);
  } catch (err) {
    logger.error("Failed to record micro-lesson view", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to record view" },
      { status: 500 }
    );
  }
}
