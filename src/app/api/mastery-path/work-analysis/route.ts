import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getStorage } from "@/lib/storage";
import { logEvent } from "@/lib/services/events";
import {
  analyzeStudentWork,
  visionAnalysisModeSchema,
} from "@/lib/services/vision-grading";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Phase 11 — POST /api/mastery-path/work-analysis
 *
 * Body (JSON):
 *   {
 *     courseId: string,
 *     imageBase64: string (no data: prefix; just the base64 payload),
 *     imageMimeType: "image/jpeg" | "image/png" | "image/webp",
 *     mode: "diagnose" | "transcribe" | "grade",
 *     taskDescription: string (≤ 600 chars; what the student is solving),
 *     conceptHintId?: string,
 *     sessionId?: string,
 *     attemptResponseId?: string,
 *   }
 *
 * Returns the persisted `WorkAnalysis` row (id + diagnosis payload).
 */

const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp"] as const;

const bodySchema = z.object({
  courseId: z.string().min(1),
  imageBase64: z.string().min(20).max(20_000_000),
  imageMimeType: z.enum(ALLOWED_MIME),
  mode: visionAnalysisModeSchema,
  taskDescription: z.string().min(3).max(600),
  conceptHintId: z.string().nullable().optional(),
  sessionId: z.string().nullable().optional(),
  attemptResponseId: z.string().nullable().optional(),
});

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId, session } = authResult;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Bad request", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId: parsed.data.courseId, studentId: userId },
    },
    select: {
      courseId: true,
      course: { select: { universityId: true } },
    },
  });
  if (!enrollment) {
    return NextResponse.json(
      { error: "Not enrolled in this course" },
      { status: 404 },
    );
  }

  // Resolve concept-hint name when provided.
  let conceptHintName: string | null = null;
  if (parsed.data.conceptHintId) {
    const concept = await db.concept.findFirst({
      where: {
        id: parsed.data.conceptHintId,
        courseId: parsed.data.courseId,
      },
      select: { id: true, name: true },
    });
    if (!concept) {
      return NextResponse.json(
        { error: "Concept hint does not belong to this course" },
        { status: 400 },
      );
    }
    conceptHintName = concept.name;
  }

  // Persist the image to storage.
  const buffer = Buffer.from(parsed.data.imageBase64, "base64");
  if (buffer.length === 0) {
    return NextResponse.json(
      { error: "Image payload decoded to empty buffer" },
      { status: 400 },
    );
  }
  const ext = mimeToExt(parsed.data.imageMimeType);
  const storagePath = `work-analyses/${userId}/${Date.now()}-${randomSlug()}.${ext}`;
  let imageUrl: string;
  try {
    imageUrl = await getStorage().save(
      storagePath,
      buffer,
      parsed.data.imageMimeType,
    );
  } catch (err) {
    logger.error("[work-analysis] storage save failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Failed to persist image; try again" },
      { status: 500 },
    );
  }

  await logEvent({
    type: "WORK_ANALYSIS_SUBMITTED",
    userId,
    courseId: parsed.data.courseId,
    payload: { storagePath, mode: parsed.data.mode },
  });

  // Run vision analysis. Best-effort — null fall-through becomes a 502
  // with a helpful message; the row is NOT persisted on failure to keep
  // /ops dashboards meaningful.
  const diagnosis = await analyzeStudentWork({
    imageBase64: parsed.data.imageBase64,
    imageMimeType: parsed.data.imageMimeType,
    mode: parsed.data.mode,
    taskDescription: parsed.data.taskDescription,
    conceptHintName,
    usageContext: {
      feature: "vision-tutor",
      userId,
      courseId: parsed.data.courseId,
      universityId: enrollment.course.universityId ?? undefined,
    },
  });

  if (!diagnosis) {
    return NextResponse.json(
      {
        error:
          "Vision analysis failed — try retaking the photo with brighter lighting, or describe what you tried in the tutor chat.",
      },
      { status: 502 },
    );
  }

  // Persist the WorkAnalysis row.
  const created = await db.workAnalysis.create({
    data: {
      studentId: userId,
      courseId: parsed.data.courseId,
      sessionId: parsed.data.sessionId ?? null,
      attemptResponseId: parsed.data.attemptResponseId ?? null,
      imageUrl,
      mode: modeToEnum(parsed.data.mode),
      taskDescription: parsed.data.taskDescription,
      conceptHintId: parsed.data.conceptHintId ?? null,
      output: diagnosis as unknown as object,
    },
    select: {
      id: true,
      mode: true,
      output: true,
      imageUrl: true,
      createdAt: true,
    },
  });

  await logEvent({
    type: "WORK_ANALYSIS_COMPLETED",
    userId,
    courseId: parsed.data.courseId,
    payload: {
      workAnalysisId: created.id,
      mode: parsed.data.mode,
      overallVerdict: diagnosis.overallVerdict,
      confidence: diagnosis.confidence,
    },
  });

  void session; // session was already consumed; suppress unused warning
  return NextResponse.json({
    workAnalysisId: created.id,
    diagnosis,
    imageUrl: created.imageUrl,
    createdAt: created.createdAt.toISOString(),
  });
}

function mimeToExt(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

function modeToEnum(
  mode: "diagnose" | "transcribe" | "grade",
): "DIAGNOSE" | "TRANSCRIBE" | "GRADE" {
  if (mode === "diagnose") return "DIAGNOSE";
  if (mode === "transcribe") return "TRANSCRIBE";
  return "GRADE";
}

function randomSlug(): string {
  return Math.random().toString(36).slice(2, 10);
}
