import { env } from "@/lib/env";
import { db } from "@/lib/db";

/**
 * Mastery Path v2 gate. Two layers, both required:
 *   1. NEXT_PUBLIC_MASTERY_PATH_V2 env flag — hides v2 entirely per environment.
 *   2. users.masteryPathV2 column — opt-in per student.
 *
 * Server-side use only (reads the DB). For client-side checks of just the env
 * flag, read process.env.NEXT_PUBLIC_MASTERY_PATH_V2 directly.
 */
export async function isV2Enabled(userId: string): Promise<boolean> {
  if (env.NEXT_PUBLIC_MASTERY_PATH_V2 !== "true") return false;
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { masteryPathV2: true },
  });
  return !!user?.masteryPathV2;
}

/**
 * Cheap env-only check usable from server components without a DB hit. Used by
 * the v1 nav to decide whether to render the "Try v2 (beta)" link at all —
 * the actual page-level guard still runs the DB check.
 */
export function isV2EnvEnabled(): boolean {
  return env.NEXT_PUBLIC_MASTERY_PATH_V2 === "true";
}
