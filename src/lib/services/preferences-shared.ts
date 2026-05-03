import { z } from "zod";

/**
 * UX Wave 6 — Client-safe slice of the preferences module.
 *
 * Holds the Zod schema, defaults, type definitions, and pure-logic
 * helpers. NO db imports here so client components can pull anything
 * they need without dragging Prisma into the browser bundle.
 *
 * Server-side code (getPreferences / updatePreferences) lives in
 * preferences.ts and re-exports everything from this file.
 */

const TimeMinuteSchema = z.number().int().min(0).max(1439);

export const DEFAULT_STREAMS = { nudges: true, system: true, social: true };
export const DEFAULT_CHANNELS = { email: true, sms: false, push: false };
export const DEFAULT_QUIET_HOURS = {
  enabled: false,
  startMinute: 22 * 60,
  endMinute: 7 * 60,
};
export const DEFAULT_VOICE_CAMERA = {
  micConsent: "unset" as const,
  cameraConsent: "unset" as const,
};
export const DEFAULT_RETENTION = {
  sessions: 365,
  photos: 180,
  voiceTranscripts: 30,
  agentMemory: 365,
};
export const DEFAULT_VISIBILITY = {
  profile: "school" as const,
  streak: "private" as const,
  handle: "school" as const,
};
export const DEFAULT_PRIVACY = {
  pauseAtlas: false,
  retentionDays: DEFAULT_RETENTION,
  visibility: DEFAULT_VISIBILITY,
};
export const DEFAULT_COACH_MARKS = { dismissed: [] as string[] };
export const DEFAULT_NOTIFICATIONS = {
  streams: DEFAULT_STREAMS,
  channels: DEFAULT_CHANNELS,
  quietHours: DEFAULT_QUIET_HOURS,
  digestCadence: "daily" as const,
};

export const NotificationStreamSchema = z.object({
  nudges: z.boolean().default(true),
  system: z.boolean().default(true),
  social: z.boolean().default(true),
});

export const NotificationChannelSchema = z.object({
  email: z.boolean().default(true),
  sms: z.boolean().default(false),
  push: z.boolean().default(false),
});

export const QuietHoursSchema = z.object({
  enabled: z.boolean().default(false),
  startMinute: TimeMinuteSchema.default(22 * 60),
  endMinute: TimeMinuteSchema.default(7 * 60),
});

export const VoiceCameraSchema = z.object({
  micConsent: z.enum(["unset", "granted", "denied"]).default("unset"),
  cameraConsent: z.enum(["unset", "granted", "denied"]).default("unset"),
});

export const RetentionDaysSchema = z.object({
  sessions: z.number().int().min(7).max(3650).default(365),
  photos: z.number().int().min(7).max(3650).default(180),
  voiceTranscripts: z.number().int().min(7).max(3650).default(30),
  agentMemory: z.number().int().min(7).max(3650).default(365),
});

export const VisibilitySchema = z.object({
  profile: z.enum(["public", "school", "private"]).default("school"),
  streak: z.enum(["public", "school", "private"]).default("private"),
  handle: z.enum(["public", "school", "private"]).default("school"),
});

export const PrivacySchema = z.object({
  pauseAtlas: z.boolean().default(false),
  retentionDays: RetentionDaysSchema.default(DEFAULT_RETENTION),
  visibility: VisibilitySchema.default(DEFAULT_VISIBILITY),
});

export const CoachMarksSchema = z.object({
  dismissed: z.array(z.string()).default([]),
});

// Atlas Mountain — per-course target grade chosen by the student. Lives here
// so we can store it without a Prisma migration; promote to a typed column
// later if analytics demand cohort-level queries.
export const TargetGradeSchema = z.enum(["A", "B", "C"]);
export type TargetGradeChoice = z.infer<typeof TargetGradeSchema>;

export const JourneyTargetSchema = z.object({
  grade: TargetGradeSchema,
  setAt: z.string(),
});
export type JourneyTarget = z.infer<typeof JourneyTargetSchema>;

export const NotificationsSchema = z.object({
  streams: NotificationStreamSchema.default(DEFAULT_STREAMS),
  channels: NotificationChannelSchema.default(DEFAULT_CHANNELS),
  quietHours: QuietHoursSchema.default(DEFAULT_QUIET_HOURS),
  digestCadence: z.enum(["off", "daily", "weekly"]).default("daily"),
});

export const SUPPORTED_LOCALES = [
  "en",
  "es",
  "fr",
  "de",
  "hi",
  "zh-CN",
] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const PreferencesSchema = z.object({
  locale: z.enum(SUPPORTED_LOCALES).default("en"),
  theme: z.enum(["light", "dark", "high-contrast", "system"]).default("system"),
  /**
   * Platform accent palette — overrides --accent-momentum (and the
   * sibling momentum-derived tokens) via a `data-accent` attribute on
   * <html>. Default "calm" replaces the earlier hardcoded orange. The
   * picker lives in /student/settings/theme.
   */
  accentPalette: z.enum(["calm", "momentum", "growth", "focus"]).default("calm"),
  timeOfDayTheme: z.boolean().default(false),
  reducedMotion: z.boolean().default(false),
  dyslexiaFont: z.boolean().default(false),
  screenReaderMode: z.boolean().default(false),
  voiceNavFlag: z.boolean().default(false),
  fontSizeScale: z.enum(["small", "default", "large"]).default("default"),

  // W7 — sound + haptics + spectacle toggles
  soundMuted: z.boolean().default(false),
  hapticsEnabled: z.boolean().default(true),
  notification: NotificationsSchema.default(DEFAULT_NOTIFICATIONS),
  voiceCamera: VoiceCameraSchema.default(DEFAULT_VOICE_CAMERA),
  privacy: PrivacySchema.default(DEFAULT_PRIVACY),
  coachMarks: CoachMarksSchema.default(DEFAULT_COACH_MARKS),
  keyboardLayout: z.enum(["qwerty", "dvorak", "colemak"]).default("qwerty"),
  preferredName: z.string().optional(),
  studyStyle: z.string().optional(),
  weeklyGoalHours: z.string().optional(),
  focusAreas: z.array(z.string()).optional(),

  // Per-course Atlas-Mountain target grade. Keyed by courseId.
  journeyTargets: z.record(z.string(), JourneyTargetSchema).default({}),

  // Phase 24 (Pillar 10) — "I need a break". ISO datetime string when
  // the pause expires; null = active. Honored by surfaces that nudge
  // the student (re-engagement banner, daily-composer, notifications)
  // — wired progressively in follow-on slices. Permissive optional
  // so older rows that pre-date this field stay valid.
  pauseUntil: z.string().datetime().nullable().optional(),

  // Phase 24 (Pillar 4) — cohort comparison opt-in. Default OFF: the
  // student must explicitly turn this on before the Coach surfaces a
  // "you're at the Nth percentile of CS 47" line. Ranking-style
  // comparisons can sting; opt-in keeps the affordance in the
  // student's hands. The service `getStudentCohortComparison` returns
  // null whenever this is false — even if cohort data is otherwise
  // sufficient.
  cohortComparisonOptIn: z.boolean().default(false),

  // Phase 24 (Pillar 10) — Strategist re-pacing for a stressful week.
  // Set when the student taps "Keep sessions short" on the
  // StressfulWeekCard; cleared when the window passes (or the
  // student dismisses). today-action caps estimatedMinutes while
  // active. ISO datetime; null/missing = no override.
  lightSessionsUntil: z.string().datetime().nullable().optional(),
});

export type Preferences = z.infer<typeof PreferencesSchema>;

export function defaultPreferences(): Preferences {
  return PreferencesSchema.parse({});
}

export function parsePreferences(raw: unknown): Preferences {
  const result = PreferencesSchema.safeParse(raw ?? {});
  if (!result.success) {
    if (typeof console !== "undefined") {
      // eslint-disable-next-line no-console
      console.warn("[preferences] malformed payload, returning defaults", result.error.issues);
    }
    return defaultPreferences();
  }
  return result.data;
}

/** Wraps midnight cleanly: `start=22:00, end=07:00` covers 22→24 + 0→7. */
export function isInQuietHours(
  prefs: Preferences,
  now: Date = new Date(),
): boolean {
  if (!prefs.notification.quietHours.enabled) return false;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const { startMinute, endMinute } = prefs.notification.quietHours;
  if (startMinute === endMinute) return false;
  if (startMinute < endMinute) {
    return minutes >= startMinute && minutes < endMinute;
  }
  return minutes >= startMinute || minutes < endMinute;
}

export function isNotificationAllowed(
  prefs: Preferences,
  stream: keyof Preferences["notification"]["streams"],
  channel: keyof Preferences["notification"]["channels"],
  now: Date = new Date(),
): { allowed: true } | { allowed: false; reason: string } {
  if (prefs.privacy.pauseAtlas) return { allowed: false, reason: "atlas-paused" };
  if (!prefs.notification.streams[stream]) {
    return { allowed: false, reason: `stream-${stream}-disabled` };
  }
  if (!prefs.notification.channels[channel]) {
    return { allowed: false, reason: `channel-${channel}-disabled` };
  }
  if (isInQuietHours(prefs, now)) {
    return { allowed: false, reason: "quiet-hours" };
  }
  return { allowed: true };
}

export function formatMinuteAsClock(minute: number): string {
  const h = Math.floor(minute / 60).toString().padStart(2, "0");
  const m = (minute % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

export function parseClockToMinute(clock: string): number {
  const [hRaw, mRaw] = clock.split(":");
  const h = Number.parseInt(hRaw ?? "0", 10);
  const m = Number.parseInt(mRaw ?? "0", 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return Math.max(0, Math.min(1439, h * 60 + m));
}

export type DeepPartial<T> = T extends object
  ? { [K in keyof T]?: DeepPartial<T[K]> }
  : T;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function deepMergePreferences<T>(base: T, patch: DeepPartial<T>): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) {
    return (patch as unknown as T) ?? base;
  }
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    if (v === undefined) continue;
    const baseVal = (base as Record<string, unknown>)[k];
    if (isPlainObject(baseVal) && isPlainObject(v)) {
      out[k] = deepMergePreferences(baseVal, v as DeepPartial<typeof baseVal>);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}
