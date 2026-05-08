/**
 * Phase 14 — Lecture Copilot public types.
 *
 * Used by the SSE endpoints, the frontend live screen, and the Lecture
 * Copilot agent. Keep client-safe — no `prisma`, `node:` imports.
 */

import { z } from "zod/v4";

// ─── Pulse summary (rolling) ─────────────────────────────────────────────

export interface PulseMinuteSummary {
  /// Minute index since session start (0 = first minute).
  minute: number;
  /// Number of pulse responses recorded in this minute.
  n: number;
  /// Average rating 1..5.
  avg: number;
  /// % of responses that were 1 or 2.
  lowPct: number;
}

export interface PulseSummary {
  minutes: PulseMinuteSummary[];
  /// Last 6 minutes only — trailing window for whisper decisions.
  trailing6m: { n: number; avg: number; lowPct: number };
}

// ─── Transcript chunk (client-safe view) ─────────────────────────────────

export interface TranscriptChunkPublic {
  id: string;
  ts: string; // ISO
  speaker: string | null;
  text: string;
  conceptMatchId: string | null;
  conceptScore: number | null;
}

// ─── Whisper card (client-safe view) ─────────────────────────────────────

export type WhisperCardKind =
  | "pulse_drop"
  | "silence"
  | "concept_drift"
  | "engagement";

export interface WhisperCardPublic {
  id: string;
  ts: string;
  headline: string;
  body: string;
  conceptId: string | null;
  kind: WhisperCardKind;
  accepted: boolean | null;
}

// ─── SSE event payloads ──────────────────────────────────────────────────

export type LectureSseEvent =
  | { type: "chunk"; chunk: TranscriptChunkPublic }
  | { type: "whisper"; card: WhisperCardPublic }
  | { type: "topic"; conceptId: string | null; conceptName: string | null }
  | { type: "pulse"; summary: PulseSummary }
  | { type: "session_started"; sessionId: string }
  | { type: "session_ended"; sessionId: string };

export type StudentLectureSseEvent =
  | {
      type: "pulse_prompt";
      promptTs: string;
      conceptId: string | null;
      conceptName: string | null;
    }
  | { type: "session_ended"; sessionId: string };

// ─── Request payloads ────────────────────────────────────────────────────

export const StartLectureRequestSchema = z.object({
  zoomMeetingId: z.string().nullable().optional(),
});
export type StartLectureRequest = z.infer<typeof StartLectureRequestSchema>;

export const PulseAnswerRequestSchema = z.object({
  rating: z.number().int().min(1).max(5),
  /// Best-effort concept the student thinks the prof is on.
  conceptId: z.string().nullable().optional(),
});
export type PulseAnswerRequest = z.infer<typeof PulseAnswerRequestSchema>;

// ─── Zoom webhook payload (subset) ───────────────────────────────────────

/// Zoom posts a JSON body when a transcript event fires. We only need
/// the meeting id, the chunk text, and a timestamp; everything else is
/// passed through but ignored.
export const ZoomTranscriptWebhookSchema = z.object({
  event: z.string(),
  payload: z.object({
    object: z.object({
      id: z.string().optional(),
      meeting_id: z.string().optional(),
      uuid: z.string().optional(),
      transcript: z
        .array(
          z.object({
            speaker: z.string().nullable().optional(),
            text: z.string(),
            ts: z.string().nullable().optional(),
          }),
        )
        .min(1),
    }),
  }),
});
export type ZoomTranscriptWebhook = z.infer<typeof ZoomTranscriptWebhookSchema>;
