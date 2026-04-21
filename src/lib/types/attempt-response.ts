/**
 * Shape stored in `AttemptResponse.answer` (Json) for every question type.
 *
 * For objective questions (multiple-choice, true/false, short-answer) the
 * existing code stores a minimal `{ value }` or free-text string. This file
 * documents the LONG_ANSWER shape specifically so the handwritten-photo
 * feature doesn't drift: every reader/writer of the field (submit route,
 * upload finalize route, vision grading service, grading UI) imports from
 * here.
 */

/** Payload for LONG_ANSWER / SHORT_ANSWER responses. All fields optional. */
export interface LongAnswerPayload {
  /** Typed text the student entered in the textarea. May coexist with a photo. */
  text?: string;

  /** Storage path (under the configured StorageProvider's bucket) of the
   *  student's handwritten-answer photo. Null/absent if they only typed. */
  photoStoragePath?: string;

  /** Original mime type as uploaded — informs HEIC→JPEG conversion
   *  during AI grading and chooses the right renderer in the grading UI. */
  photoMimeType?: string;

  /** Display-only filename from the user's device; shown next to the
   *  thumbnail in the grading UI so the professor has human-readable context. */
  photoOriginalName?: string;

  /** AI-OCR transcript of the handwriting, populated by the vision grader
   *  after submit. Makes the answer searchable and lets the professor verify
   *  the AI read the handwriting correctly before trusting the score. */
  photoTranscript?: string;
}

/** Type guard: does this `answer` JSON contain a handwritten photo ref? */
export function hasPhoto(
  answer: unknown
): answer is LongAnswerPayload & { photoStoragePath: string } {
  if (!answer || typeof answer !== "object") return false;
  const a = answer as Partial<LongAnswerPayload>;
  return typeof a.photoStoragePath === "string" && a.photoStoragePath.length > 0;
}

/** Merge a new partial payload into an existing `answer` JSON without
 *  clobbering fields the caller didn't set. The submit route stores typed
 *  text; the upload finalize route stores photo fields; both may fire in
 *  either order, so both must preserve the other's fields.
 *
 *  Strips `undefined` entries so Prisma's `InputJsonValue` accepts the
 *  result. Callers that want to CLEAR a field pass `undefined` for it;
 *  this function drops the key entirely rather than writing
 *  `"field": undefined` (which Prisma rejects). */
export function mergeLongAnswer(
  current: unknown,
  update: Partial<LongAnswerPayload>
): Record<string, string> {
  const base: Record<string, unknown> =
    current && typeof current === "object"
      ? { ...(current as Record<string, unknown>) }
      : {};
  const merged: Record<string, unknown> = { ...base, ...update };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(merged)) {
    if (typeof v === "string" && v.length > 0) out[k] = v;
  }
  return out;
}
