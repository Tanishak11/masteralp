/**
 * UX Wave 8 — Generative per-user branding.
 *
 * Pure function. Every Atlas student gets a deterministic okLCh accent
 * (hue 0–359, saturation 0.10–0.25, lightness 0.65–0.78) derived from
 * a stable seed:
 *
 *   accent.hue        = FNV-1a(seed) mod 360
 *   accent.saturation = 0.10 + (FNV-1a(seed,'s') mod 1500) / 10000
 *   accent.lightness  = 0.65 + (FNV-1a(seed,'l') mod 1300) / 10000
 *
 * The base seed is `User.id`. When `User.preferences.accentLocked` is
 * true, the seed is frozen to the first computation; when the user
 * shuffles their accent, we pass a salt suffix. When a "study
 * fingerprint" is provided, it modulates saturation gently (intensive
 * studiers get slightly more saturated accents — purely cosmetic).
 *
 * Returns CSS-friendly oklch() strings + raw numeric components for
 * shaders / SVG gradients.
 */

export interface PersonalAccent {
  /** 0–359 */
  hue: number;
  /** 0–1 */
  saturation: number;
  /** 0–1 */
  lightness: number;
  /** Pre-formatted CSS color, e.g. `oklch(0.78 0.180 150)` */
  css: string;
  /** Pre-formatted "soft" variant for backgrounds/gradients. */
  softCss: string;
  /** Pre-formatted "deep" variant for strong fills/borders. */
  deepCss: string;
}

export interface StudyFingerprint {
  /** Avg minutes/day, 0..240. */
  minutesPerDay?: number;
  /** Number of distinct sessions in last 30d, 0..200. */
  sessionCount?: number;
  /** Longest streak in days, 0..365. */
  streakLength?: number;
}

const TWO_PI = Math.PI * 2;

export function computePersonalAccent(
  userId: string,
  options: { saltSuffix?: string; fingerprint?: StudyFingerprint } = {},
): PersonalAccent {
  const seed = `${userId}${options.saltSuffix ? `::${options.saltSuffix}` : ""}`;
  const hue = fnv1a(seed) % 360;
  const sBase = 0.1 + (fnv1a(`${seed}::s`) % 1500) / 10000;
  const lBase = 0.65 + (fnv1a(`${seed}::l`) % 1300) / 10000;

  // Fingerprint modulation — intensive studiers get +0.04 saturation,
  // long streaks get +0.02 saturation. Caps at 0.32.
  let s = sBase;
  if (options.fingerprint) {
    const m = clamp(options.fingerprint.minutesPerDay ?? 0, 0, 240) / 240;
    const sl = clamp(options.fingerprint.streakLength ?? 0, 0, 365) / 365;
    s += m * 0.04 + sl * 0.02;
  }
  s = clamp(s, 0.06, 0.32);

  const lightness = lBase;
  const css = `oklch(${lightness.toFixed(3)} ${s.toFixed(3)} ${hue})`;
  const softCss = `oklch(${(lightness + 0.1).toFixed(3)} ${(s * 0.6).toFixed(3)} ${hue})`;
  const deepCss = `oklch(${(lightness - 0.18).toFixed(3)} ${(s + 0.05).toFixed(3)} ${hue})`;

  return { hue, saturation: s, lightness, css, softCss, deepCss };
}

/** Return a CSS-ready linear-gradient string for header surfaces. */
export function accentGradient(accent: PersonalAccent, opacity = 0.55): string {
  return `linear-gradient(135deg, oklch(${(accent.lightness + 0.2).toFixed(
    3,
  )} ${(accent.saturation * 0.6).toFixed(3)} ${accent.hue} / ${opacity}), var(--surface-elevated))`;
}

/** Returns a list of N evenly-spaced suggested hues to show in the
 * "shuffle accent" picker so users can preview alternatives without
 * randomly cycling. */
export function suggestedHues(userId: string, count = 6): string[] {
  const base = fnv1a(userId);
  return Array.from({ length: count }, (_, i) => {
    const offset = Math.floor((TWO_PI * i) / count * (180 / Math.PI));
    return String((base + offset * 47) % 360);
  });
}

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
