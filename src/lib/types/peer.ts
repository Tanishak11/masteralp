/**
 * Phase 19 — peer-loop shared types.
 *
 * The DB tables (`peer_sessions`) live in prisma/schema.prisma. The
 * shapes here capture the in-memory views: transcript message shape,
 * orchestrator event shape, agent input/output, teach-back score
 * shape.
 */

import { z } from "zod/v4";
import type {
  PeerSessionKind,
  PeerSessionStatus,
} from "@/generated/prisma/enums";

// ─── Transcript ────────────────────────────────────────────────────────

export type TranscriptRole = "student" | "peer" | "atlas";

export const transcriptMessageSchema = z.object({
  role: z.enum(["student", "peer", "atlas"]),
  /** User.id for student/peer roles; "synthetic-peer" or "atlas" otherwise. */
  authorId: z.string(),
  /** ISO timestamp. */
  ts: z.string(),
  text: z.string().min(1).max(5000),
});
export type TranscriptMessage = z.infer<typeof transcriptMessageSchema>;

export const transcriptSchema = z.array(transcriptMessageSchema);

// ─── Orchestrator events ───────────────────────────────────────────────

/** Per-session pub/sub event shapes. Mirrors the Phase 14 lecture
 *  pattern: SSE streams parse `data:` lines as one of these. */
export type PeerOrchestratorEvent =
  | { type: "message"; message: TranscriptMessage }
  | { type: "peer_joined"; sessionId: string; participantIds: string[] }
  | { type: "peer_left"; sessionId: string; userId: string }
  | { type: "ended"; sessionId: string; status: PeerSessionStatus }
  | {
      type: "graded";
      sessionId: string;
      scoresByParticipantId: Record<string, TeachBackScore>;
    };

// ─── Synthetic-peer agent ───────────────────────────────────────────────

export const syntheticPeerInputSchema = z.object({
  conceptId: z.string(),
  conceptName: z.string(),
  recentTranscript: z.array(transcriptMessageSchema).max(20),
  studentLastTurn: z.string(),
});
export type SyntheticPeerInput = z.infer<typeof syntheticPeerInputSchema>;

export const syntheticPeerOutputSchema = z.object({
  message: z.string().min(1).max(800),
  /** Discriminator the UI uses to render slightly differently
   *  (questions get a "?" indicator). */
  kind: z.enum(["question", "comment", "wrap_up"]),
});
export type SyntheticPeerOutput = z.infer<typeof syntheticPeerOutputSchema>;

// ─── Teach-back score ──────────────────────────────────────────────────

export interface TeachBackScore {
  /** 0..1, holistic. */
  score: number;
  criteria: Array<{
    name: string;
    /** 0..1 per criterion. */
    score: number;
    note?: string;
  }>;
}

export type TeachBackScoresByUser = Record<string, TeachBackScore>;

// ─── Surface views ─────────────────────────────────────────────────────

/** Lobby / queue-page shape. */
export interface PeerSessionView {
  id: string;
  kind: PeerSessionKind;
  status: PeerSessionStatus;
  courseId: string | null;
  conceptId: string | null;
  conceptName: string | null;
  participantIds: string[];
  startedAt: string;
  pairedAt: string | null;
  endedAt: string | null;
}

/** Anonymous label resolver. Gives each participant a stable
 *  "Student A" / "Student B" label per session. */
export function anonymousLabelFor(
  participantIds: string[],
  userId: string,
): string {
  const idx = participantIds.indexOf(userId);
  if (idx < 0) return "Observer";
  return `Student ${String.fromCharCode(65 + idx)}`;
}
