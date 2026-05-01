import type { SupportedLocale } from "@/lib/services/preferences-shared";

/**
 * UX Wave 6 — Intl-backed date/number/relative formatting.
 *
 * Thin wrappers around the platform Intl APIs so callers don't have to
 * remember the `new Intl.X(locale, options)` ceremony. All take an
 * explicit locale to keep them callable from server components where
 * `useLocale()` is unavailable.
 */

export function formatDate(
  value: Date | string | number,
  locale: SupportedLocale = "en",
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium" },
): string {
  const d = typeof value === "string" || typeof value === "number" ? new Date(value) : value;
  return new Intl.DateTimeFormat(locale, options).format(d);
}

export function formatTime(
  value: Date | string | number,
  locale: SupportedLocale = "en",
  options: Intl.DateTimeFormatOptions = { timeStyle: "short" },
): string {
  const d = typeof value === "string" || typeof value === "number" ? new Date(value) : value;
  return new Intl.DateTimeFormat(locale, options).format(d);
}

export function formatNumber(
  value: number,
  locale: SupportedLocale = "en",
  options: Intl.NumberFormatOptions = {},
): string {
  return new Intl.NumberFormat(locale, options).format(value);
}

export function formatPercent(
  value: number,
  locale: SupportedLocale = "en",
  fractionDigits = 0,
): string {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

const RELATIVE_UNITS: { unit: Intl.RelativeTimeFormatUnit; ms: number }[] = [
  { unit: "year", ms: 31_536_000_000 },
  { unit: "month", ms: 2_592_000_000 },
  { unit: "week", ms: 604_800_000 },
  { unit: "day", ms: 86_400_000 },
  { unit: "hour", ms: 3_600_000 },
  { unit: "minute", ms: 60_000 },
  { unit: "second", ms: 1_000 },
];

/** Returns "3 minutes ago" / "in 2 days" style strings. */
export function formatRelative(
  target: Date | string | number,
  locale: SupportedLocale = "en",
  reference: Date = new Date(),
): string {
  const d = typeof target === "string" || typeof target === "number" ? new Date(target) : target;
  const diff = d.getTime() - reference.getTime();
  const absDiff = Math.abs(diff);
  const fmt = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const { unit, ms } of RELATIVE_UNITS) {
    if (absDiff >= ms || unit === "second") {
      return fmt.format(Math.round(diff / ms), unit);
    }
  }
  return fmt.format(0, "second");
}

/** RTL detection. Right now Hindi + Arabic-style locales aren't in our
 * matrix, but we audit layout against `dir="rtl"` so the addition is
 * a one-line change. */
export function getDirection(locale: SupportedLocale): "ltr" | "rtl" {
  // None of our 6 supported locales are RTL today. The Atlas-Edu Arabic
  // pilot would add "ar" / "he" to SUPPORTED_LOCALES and flip them here.
  return "ltr";
}
