"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { createElement } from "react";
import type { SupportedLocale } from "@/lib/services/preferences-shared";
import { formatICU } from "./format-icu";

/**
 * UX Wave 6 — Lightweight in-house i18n.
 *
 * One useT(namespace) hook reading from src/messages/<locale>.json with
 * an English fallback per key. No dep on next-intl, no [locale] route
 * prefix. Locale is resolved server-side from User.preferences.locale
 * and threaded into LocaleProvider mounted in the root layout.
 *
 * Supports: simple `{var}` interpolation, ICU `plural`, ICU `select`.
 * Missing keys log a warning in development and fall back to the key
 * path itself so the UI never silently goes blank.
 */

export type Messages = Record<string, unknown>;

interface LocaleContextValue {
  locale: SupportedLocale;
  messages: Messages;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: "en",
  messages: {},
});

export function LocaleProvider({
  locale,
  messages,
  children,
}: {
  locale: SupportedLocale;
  messages: Messages;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ locale, messages }), [locale, messages]);
  return createElement(LocaleContext.Provider, { value }, children);
}

export function useLocale(): SupportedLocale {
  return useContext(LocaleContext).locale;
}

export type TranslateFn = (
  key: string,
  params?: Record<string, string | number | boolean>,
) => string;

/** Pull a translation by dotted-key path. Falls back to the key itself
 * if missing. ICU `{var}`, `plural`, `select` are expanded against
 * `params`. */
export function useT(namespace?: string): TranslateFn {
  const { locale, messages } = useContext(LocaleContext);
  return (key, params) => {
    const fullKey = namespace ? `${namespace}.${key}` : key;
    const template = lookupMessage(messages, fullKey);
    if (template === undefined) {
      if (process.env.NODE_ENV !== "production") {
        // eslint-disable-next-line no-console
        console.warn(`[i18n] missing key "${fullKey}" for locale "${locale}"`);
      }
      return fullKey;
    }
    return formatICU(template, params ?? {}, locale);
  };
}

function lookupMessage(messages: Messages, dottedKey: string): string | undefined {
  const parts = dottedKey.split(".");
  let cursor: unknown = messages;
  for (const part of parts) {
    if (cursor && typeof cursor === "object" && part in (cursor as object)) {
      cursor = (cursor as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof cursor === "string" ? cursor : undefined;
}
