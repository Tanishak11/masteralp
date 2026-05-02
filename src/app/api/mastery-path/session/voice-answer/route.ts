import { NextResponse } from "next/server";
import OpenAI from "openai";

import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { scoreTeachBack } from "@/lib/services/teach-back";

/**
 * POST /api/mastery-path/session/voice-answer — Phase 11 P11/6.
 *
 * Voice teach-back endpoint. Receives a recorded audio Blob from the
 * student's mic (multipart form-data), transcribes it via OpenAI
 * Whisper, then runs the transcript through the existing
 * `scoreTeachBack` grader (mechanism / transfer / terminology) and
 * persists the result to ReflectionScore.
 *
 * Body (multipart/form-data):
 *   - sessionId: string  — owning StudySession.id
 *   - audio:     Blob    — recorded audio (≤ 25 MB, Whisper limit)
 *
 * Returns:
 *   {
 *     transcript: string,
 *     scores: { mechanism: number, transfer: number, terminology: number },
 *     overallScore: number,
 *     oneLineFeedback: string,
 *     followUpQ: string,
 *   }
 *
 * The audio bytes are never persisted — only the transcript lives in
 * `ReflectionScore.teachBackText`.
 */

const WHISPER_MODEL = "whisper-1";
const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MB Whisper hard limit
const MIN_TRANSCRIPT_CHARS = 30;

export async function POST(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return apiError("invalid multipart form-data");
  }

  const sessionId = formData.get("sessionId");
  if (typeof sessionId !== "string" || sessionId.length === 0) {
    return apiError("sessionId is required");
  }

  const audio = formData.get("audio");
  if (!(audio instanceof Blob)) {
    return apiError("audio file is required");
  }
  if (audio.size === 0) {
    return apiError("audio is empty — try recording again");
  }
  if (audio.size > MAX_AUDIO_BYTES) {
    return apiError("audio too large (max 25 MB) — keep teach-back under ~3 min");
  }

  // Verify session ownership before any LLM spend.
  const session = await db.studySession.findUnique({
    where: { id: sessionId },
    select: { studentId: true, conceptId: true, topicName: true },
  });
  if (!session) return apiError("session not found", 404);
  if (session.studentId !== userId) return apiError("forbidden", 403);

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey === "sk-placeholder") {
    return apiError("voice transcription unavailable (missing OPENAI_API_KEY)", 503);
  }

  // Transcribe via Whisper. Wrap the Blob in a File so the SDK can
  // detect the filename/extension Whisper requires.
  const t0 = Date.now();
  let transcript: string;
  try {
    const filename = inferFilename(audio.type);
    const audioFile = new File([audio], filename, {
      type: audio.type || "audio/webm",
    });

    const openai = new OpenAI({ apiKey });
    const transcription = await openai.audio.transcriptions.create({
      file: audioFile,
      model: WHISPER_MODEL,
    });
    transcript = transcription.text.trim();
  } catch (err) {
    logger.error("/voice-answer: Whisper transcription failed", {
      sessionId,
      audioBytes: audio.size,
      audioType: audio.type,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("transcription failed — please retry", 502);
  }

  logger.info("/voice-answer: transcribed", {
    sessionId,
    chars: transcript.length,
    audioBytes: audio.size,
    durationMs: Date.now() - t0,
  });

  if (transcript.length < MIN_TRANSCRIPT_CHARS) {
    return NextResponse.json(
      {
        transcript,
        scores: null,
        overallScore: null,
        oneLineFeedback:
          "Couldn't pick up enough words — try again with a slightly longer explanation (a sentence or two).",
        followUpQ: "",
        tooShort: true,
      },
      { status: 200 },
    );
  }

  // Concept name (best-effort) for the grader's Socratic follow-up.
  let conceptName: string | null = null;
  if (session.conceptId) {
    const c = await db.concept
      .findUnique({
        where: { id: session.conceptId },
        select: { name: true },
      })
      .catch(() => null);
    conceptName = c?.name ?? null;
  }

  try {
    const result = await scoreTeachBack({
      sessionId,
      studentId: userId,
      teachBackText: transcript,
      conceptName,
      topicName: session.topicName ?? null,
    });

    return NextResponse.json({
      transcript,
      scores: {
        mechanism: result.mechanismScore,
        transfer: result.transferScore,
        terminology: result.terminologyScore,
      },
      overallScore: result.overallScore,
      oneLineFeedback: result.rationale,
      followUpQ: result.followUpQ,
    });
  } catch (err) {
    logger.error("/voice-answer: scoreTeachBack failed", {
      sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
    // Return the transcript anyway so the student sees their own words.
    return NextResponse.json(
      {
        transcript,
        scores: null,
        overallScore: null,
        oneLineFeedback:
          "Saved your spoken teach-back, but the grader is unavailable right now.",
        followUpQ: "",
        gradingFailed: true,
      },
      { status: 200 },
    );
  }
}

/**
 * Whisper inspects the file extension to pick a decoder. MediaRecorder
 * defaults to `audio/webm;codecs=opus` on Chromium; Safari emits
 * `audio/mp4`. Fall back to `.webm` when the browser didn't supply a
 * mime — Whisper handles webm/opus reliably.
 */
function inferFilename(mime: string): string {
  if (!mime) return "speech.webm";
  if (mime.includes("mp4")) return "speech.mp4";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "speech.mp3";
  if (mime.includes("wav")) return "speech.wav";
  if (mime.includes("ogg")) return "speech.ogg";
  return "speech.webm";
}
