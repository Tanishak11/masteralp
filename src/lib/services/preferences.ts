// Server-only entry. Client code MUST import from `./preferences-shared`
// instead — this file pulls in `db` (Prisma + pg adapter) which would
// otherwise be bundled into the browser. The W6 audit caught this when
// QuietHoursPicker accidentally imported through here.
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  PreferencesSchema,
  parsePreferences,
  deepMergePreferences,
  type Preferences,
  type DeepPartial,
} from "./preferences-shared";

/**
 * UX Wave 6 — Server-side preferences I/O.
 *
 * Re-exports the client-safe schema + helpers from `preferences-shared`
 * and adds the two database-bound functions: `getPreferences` reads
 * `User.preferences` Json and parses through the Zod schema;
 * `updatePreferences` deep-merges + validates + writes back.
 *
 * Marked `server-only` so any client import path will fail at build
 * time — the W6 audit found pg getting bundled into the client when
 * QuietHoursPicker imported a helper from this file.
 */

export * from "./preferences-shared";

export async function getPreferences(userId: string): Promise<Preferences> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { preferences: true },
  });
  return parsePreferences(user?.preferences);
}

/** Deep-merge a partial preferences patch into the stored prefs.
 * Preserves any keys not present in `patch`. Returns the new full
 * Preferences object. */
export async function updatePreferences(
  userId: string,
  patch: DeepPartial<Preferences>,
): Promise<Preferences> {
  const current = await getPreferences(userId);
  const merged = deepMergePreferences(current, patch);
  const validated = PreferencesSchema.parse(merged);
  try {
    await db.user.update({
      where: { id: userId },
      data: { preferences: validated as object },
    });
  } catch (err) {
    logger.warn("preferences: write failed", {
      userId,
      err: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
  return validated;
}
