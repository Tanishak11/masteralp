import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { EmotionalTonePreference } from "@/generated/prisma/client";

/**
 * Emotional Tone setting — Phase 22 (Pillar 8) P-tone/1.
 *
 * The "how do you want Atlas to talk to you?" picker on /student/coach.
 * Plan §4.8: a dead-simple opt-in with four levels:
 *   DIRECT — concise, no padding.
 *   WARM   — encouraging, occasional reassurance. (default)
 *   COACH  — explicit motivation, push-mode.
 *   QUIET  — minimum text, no nudges.
 *
 * Schema (`EmotionalToneSetting`) is one row per student with a
 * default of WARM. This service is the only sanctioned read/write
 * path so any future agent wiring can grep for callers.
 *
 * Out of scope for this slice:
 *   - Plumbing the preference into Coach agents' input bundles
 *     (touches every Coach agent — separate slice).
 *   - Auto-detection of emotional state from signal patterns
 *     (separate slice; needs new event aggregation infra).
 */

export const TONE_OPTIONS: ReadonlyArray<{
  value: EmotionalTonePreference;
  label: string;
  description: string;
}> = [
  {
    value: "DIRECT",
    label: "Direct",
    description: "Concise. No padding. Get to the point.",
  },
  {
    value: "WARM",
    label: "Warm",
    description: "Encouraging. Occasional reassurance.",
  },
  {
    value: "COACH",
    label: "Coach",
    description: "Explicit motivation. Push-mode.",
  },
  {
    value: "QUIET",
    label: "Quiet",
    description: "Minimum text. No nudges.",
  },
];

const DEFAULT_TONE: EmotionalTonePreference = "WARM";

export async function getStudentTone(
  studentId: string,
): Promise<EmotionalTonePreference> {
  const row = await db.emotionalToneSetting
    .findUnique({
      where: { studentId },
      select: { preference: true },
    })
    .catch((err) => {
      logger.warn("emotional-tone: read failed", {
        studentId,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    });
  return row?.preference ?? DEFAULT_TONE;
}

export async function setStudentTone(
  studentId: string,
  preference: EmotionalTonePreference,
): Promise<{ ok: true } | { ok: false; reason: "persist_failed" }> {
  try {
    await db.emotionalToneSetting.upsert({
      where: { studentId },
      create: { studentId, preference },
      update: { preference },
    });
    return { ok: true };
  } catch (err) {
    logger.error("emotional-tone: write failed", {
      studentId,
      preference,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, reason: "persist_failed" };
  }
}
