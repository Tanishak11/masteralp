import { cookies, headers } from "next/headers";
import { SUPPORTED_LOCALES, type SupportedLocale } from "@/lib/services/preferences-shared";
import { getPreferences } from "@/lib/services/preferences";
import type { Messages } from ".";

const LOCALE_COOKIE = "atlas-locale";

/**
 * UX Wave 6 — Server-side locale resolution.
 *
 * Order of precedence:
 *   1. User.preferences.locale (when authed)
 *   2. atlas-locale cookie (set on language change for unauthed visitors)
 *   3. Accept-Language header best match
 *   4. "en"
 */

export async function resolveLocale(userId?: string | null): Promise<SupportedLocale> {
  if (userId) {
    const prefs = await getPreferences(userId);
    if (prefs.locale && (SUPPORTED_LOCALES as readonly string[]).includes(prefs.locale)) {
      return prefs.locale;
    }
  }
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get(LOCALE_COOKIE)?.value;
  if (cookieLocale && isSupported(cookieLocale)) return cookieLocale;
  const hdrs = await headers();
  const acceptLanguage = hdrs.get("accept-language") ?? "";
  return matchAcceptLanguage(acceptLanguage);
}

export function matchAcceptLanguage(accept: string): SupportedLocale {
  // Parse `en-US,en;q=0.9,fr;q=0.7` style header. Pick the first match.
  const candidates = accept
    .split(",")
    .map((part) => {
      const [tag, q] = part.split(";").map((s) => s.trim());
      const quality = q?.startsWith("q=") ? Number.parseFloat(q.slice(2)) : 1;
      return { tag: (tag ?? "").toLowerCase(), quality: Number.isFinite(quality) ? quality : 1 };
    })
    .sort((a, b) => b.quality - a.quality);
  for (const cand of candidates) {
    const exact = SUPPORTED_LOCALES.find((l) => l.toLowerCase() === cand.tag);
    if (exact) return exact;
    const base = cand.tag.split("-")[0];
    const baseMatch = SUPPORTED_LOCALES.find((l) => l.toLowerCase().startsWith(`${base}-`) || l.toLowerCase() === base);
    if (baseMatch) return baseMatch;
  }
  return "en";
}

function isSupported(value: string): value is SupportedLocale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/** Load a locale's message JSON. Falls back to English on missing
 * import (e.g. Spanish file is empty) — the per-key fallback in useT()
 * handles partial coverage at runtime. */
export async function loadMessages(locale: SupportedLocale): Promise<Messages> {
  try {
    const mod = await import(`@/messages/${locale}.json`);
    return (mod.default ?? {}) as Messages;
  } catch {
    const fallback = await import("@/messages/en.json");
    return fallback.default as Messages;
  }
}

export async function loadMessagesWithFallback(locale: SupportedLocale): Promise<Messages> {
  const [primary, en] = await Promise.all([
    loadMessages(locale),
    locale === "en" ? Promise.resolve({} as Messages) : loadMessages("en"),
  ]);
  // Merge English under primary so missing keys resolve to English.
  return deepMerge(en, primary);
}

function deepMerge(a: Messages, b: Messages): Messages {
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const av = (a as Record<string, unknown>)[k];
    if (isObj(av) && isObj(v)) {
      out[k] = deepMerge(av as Messages, v as Messages);
    } else {
      out[k] = v;
    }
  }
  return out as Messages;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
