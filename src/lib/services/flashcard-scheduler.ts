/**
 * SM-2 spaced-repetition scheduler (Anki-style, simplified).
 *
 * Grade scale (caller-facing):
 *   0 = Again  — student got it wrong or couldn't recall → reset schedule
 *   1 = Hard   — recalled with significant difficulty
 *   2 = Good   — recalled with some effort (the expected baseline)
 *   3 = Easy   — trivial recall → stretch the interval
 *
 * Returns a fresh schedule state; does NOT touch the database. The API
 * route (src/app/api/student/flashcards/[id]/review/route.ts) persists it.
 *
 * References:
 *   - SuperMemo SM-2 algorithm (1987)
 *   - Anki's implementation notes
 *
 * Implementation notes:
 *   - `repetitions` counts consecutive non-Again grades. Any Again resets
 *     it to 0 so the card returns to re-learning quickly.
 *   - `easeFactor` is clamped to [1.3, 3.0]. Going below 1.3 causes
 *     intervals to collapse; above 3.0 is empirically unreliable.
 *   - Very-new cards (repetitions 0) use fixed step intervals instead of
 *     EF math — standard SM-2 quirk to avoid "1 day → 6 days" jumps.
 */

export type Grade = 0 | 1 | 2 | 3;

export interface ReviewState {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  dueAt: Date;
  lastReviewedAt: Date | null;
  lastGrade: number | null;
}

const MIN_EASE = 1.3;
const MAX_EASE = 3.0;

/** Initial state used when a flashcard is first shown to a student. Due now. */
export function newReviewState(): ReviewState {
  return {
    easeFactor: 2.5,
    intervalDays: 0,
    repetitions: 0,
    dueAt: new Date(),
    lastReviewedAt: null,
    lastGrade: null,
  };
}

/**
 * Compute the next schedule after the student grades a card.
 *
 * `now` is parameterized for testability — callers in production should
 * pass `new Date()` or `undefined` (which defaults to it).
 */
export function scheduleNext(
  current: ReviewState,
  grade: Grade,
  now: Date = new Date(),
): ReviewState {
  // Grade 0 (Again) — reset the schedule, show again in ~10 minutes.
  if (grade === 0) {
    return {
      easeFactor: clampEase(current.easeFactor - 0.2),
      intervalDays: 0,
      repetitions: 0,
      dueAt: addMinutes(now, 10),
      lastReviewedAt: now,
      lastGrade: 0,
    };
  }

  // Grades 1..3: update easeFactor per SM-2 formula.
  //   new_EF = EF + (0.1 - (3-q) * (0.08 + (3-q) * 0.02))
  // With our q ∈ {1,2,3}:
  //   q=1 (Hard): -0.14
  //   q=2 (Good):  0.0
  //   q=3 (Easy): +0.10
  const q = grade;
  const efDelta = 0.1 - (3 - q) * (0.08 + (3 - q) * 0.02);
  const easeFactor = clampEase(current.easeFactor + efDelta);

  const repetitions = current.repetitions + 1;
  let intervalDays: number;

  if (repetitions === 1) {
    intervalDays = grade === 1 ? 1 : 1; // first success → 1 day regardless
  } else if (repetitions === 2) {
    intervalDays = grade === 1 ? 3 : 6; // second success → 3 or 6 days
  } else {
    // Subsequent successes: multiply by ease factor.
    // "Hard" still grows but more conservatively (0.85×).
    const base = current.intervalDays * easeFactor;
    intervalDays = Math.round(grade === 1 ? base * 0.85 : base);
  }

  // Cap at ~180 days to avoid runaway scheduling for cards the student
  // marks Easy every time. At 180 days we've clearly over-learned it.
  intervalDays = Math.min(Math.max(intervalDays, 1), 180);

  return {
    easeFactor,
    intervalDays,
    repetitions,
    dueAt: addDays(now, intervalDays),
    lastReviewedAt: now,
    lastGrade: grade,
  };
}

function clampEase(ef: number): number {
  if (!Number.isFinite(ef)) return 2.5;
  return Math.min(MAX_EASE, Math.max(MIN_EASE, Number(ef.toFixed(2))));
}

function addDays(d: Date, days: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  return out;
}

function addMinutes(d: Date, mins: number): Date {
  return new Date(d.getTime() + mins * 60 * 1000);
}

/** Human-readable "next review in …" for the UI. */
export function formatNextReview(dueAt: Date, now: Date = new Date()): string {
  const ms = dueAt.getTime() - now.getTime();
  if (ms < 0) return "now";
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  return `${days}d`;
}
