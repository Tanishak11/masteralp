"use client";

import { useMemo } from "react";
import { useSession } from "next-auth/react";
import {
  computePersonalAccent,
  type PersonalAccent,
} from "@/lib/services/branding/personal-accent";
import { usePreferences } from "@/hooks/use-preferences";

/**
 * UX Wave 8 — Client hook for the signed-in user's personal accent.
 *
 * Reads `User.id` from the session + `preferences.accentSalt` (optional
 * shuffle salt) from preferences. Memoized so re-renders don't recompute
 * the FNV-1a hash; the result is stable across renders.
 *
 * Falls back to a neutral momentum accent for unauthenticated visitors.
 */
export function usePersonalAccent(): PersonalAccent {
  const { data: session } = useSession();
  const { preferences } = usePreferences();
  const userId = session?.user?.id;
  const saltSuffix =
    typeof preferences === "object" && preferences && "accentSalt" in preferences
      ? String((preferences as { accentSalt?: string }).accentSalt ?? "")
      : "";

  return useMemo(() => {
    if (!userId) {
      return {
        hue: 65,
        saturation: 0.18,
        lightness: 0.78,
        css: "oklch(0.78 0.180 65)",
        softCss: "oklch(0.92 0.080 65)",
        deepCss: "oklch(0.62 0.180 65)",
      };
    }
    return computePersonalAccent(userId, { saltSuffix });
  }, [userId, saltSuffix]);
}
