/**
 * UX Wave 6 — Preferences round-trip smoke.
 *
 * Pure-logic checks (no DB): the Zod schema parses defaults, accepts
 * partial patches, deep-merges nested fields, computes quiet-hours
 * inclusion correctly, and isNotificationAllowed returns the right
 * skip reason.
 */

import {
  PreferencesSchema,
  defaultPreferences,
  parsePreferences,
  isInQuietHours,
  isNotificationAllowed,
  formatMinuteAsClock,
  parseClockToMinute,
} from "../../src/lib/services/preferences-shared";

let pass = 0;
let fail = 0;

function check(label: string, ok: boolean) {
  if (ok) {
    console.log(`  ✓ ${label}`);
    pass++;
  } else {
    console.log(`  ✗ ${label}`);
    fail++;
  }
}

function section(name: string) {
  console.log(`[${name}]`);
}

// ── defaults ──
section("defaults");
const defaults = defaultPreferences();
check("locale defaults to en", defaults.locale === "en");
check("theme defaults to system", defaults.theme === "system");
check("nudges stream enabled by default", defaults.notification.streams.nudges === true);
check("email channel enabled by default", defaults.notification.channels.email === true);
check("push channel disabled by default", defaults.notification.channels.push === false);
check("quiet hours disabled by default", defaults.notification.quietHours.enabled === false);
check("retention sessions defaults to 365 days", defaults.privacy.retentionDays.sessions === 365);
check("dyslexia font off by default", defaults.dyslexiaFont === false);

// ── parsePreferences with bad input ──
section("parsePreferences fallback");
const fromBad = parsePreferences({ locale: "klingon", weeklyGoalHours: 5 });
check("malformed locale falls back to en", fromBad.locale === "en");

// ── partial patch via PreferencesSchema.partial ──
section("partial patch");
const partial = PreferencesSchema.partial().safeParse({
  notification: { streams: { nudges: false } },
});
check("partial parse succeeds", partial.success);

// ── quiet hours wrap-around midnight ──
section("isInQuietHours");
const qhPrefs = parsePreferences({
  notification: {
    quietHours: { enabled: true, startMinute: 22 * 60, endMinute: 7 * 60 },
  },
});
check(
  "23:00 falls inside 22:00–07:00 wrap window",
  isInQuietHours(qhPrefs, new Date("2026-04-30T23:00:00")),
);
check(
  "03:00 falls inside 22:00–07:00 wrap window",
  isInQuietHours(qhPrefs, new Date("2026-04-30T03:00:00")),
);
check(
  "12:00 is outside 22:00–07:00 wrap window",
  !isInQuietHours(qhPrefs, new Date("2026-04-30T12:00:00")),
);
check(
  "07:00 boundary: end-exclusive → outside",
  !isInQuietHours(qhPrefs, new Date("2026-04-30T07:00:00")),
);

const qhSameDay = parsePreferences({
  notification: {
    quietHours: { enabled: true, startMinute: 13 * 60, endMinute: 14 * 60 },
  },
});
check(
  "13:30 inside same-day 13:00–14:00 window",
  isInQuietHours(qhSameDay, new Date("2026-04-30T13:30:00")),
);
check(
  "12:00 outside same-day window",
  !isInQuietHours(qhSameDay, new Date("2026-04-30T12:00:00")),
);

const qhDisabled = parsePreferences({
  notification: { quietHours: { enabled: false } },
});
check("quiet hours disabled returns false", !isInQuietHours(qhDisabled, new Date()));

// ── isNotificationAllowed combines gates ──
section("isNotificationAllowed");
const all = parsePreferences({});
const ok = isNotificationAllowed(all, "nudges", "email");
check("default state allows nudges over email", ok.allowed);

const paused = parsePreferences({ privacy: { pauseAtlas: true } });
const pausedRes = isNotificationAllowed(paused, "nudges", "email");
check(
  "paused: returns atlas-paused reason",
  !pausedRes.allowed && pausedRes.reason === "atlas-paused",
);

const streamOff = parsePreferences({
  notification: { streams: { nudges: false } },
});
const streamOffRes = isNotificationAllowed(streamOff, "nudges", "email");
check(
  "stream off: returns stream-nudges-disabled reason",
  !streamOffRes.allowed && streamOffRes.reason === "stream-nudges-disabled",
);

const channelOff = parsePreferences({
  notification: { channels: { email: false } },
});
const channelOffRes = isNotificationAllowed(channelOff, "nudges", "email");
check(
  "channel off: returns channel-email-disabled reason",
  !channelOffRes.allowed && channelOffRes.reason === "channel-email-disabled",
);

const qhActive = parsePreferences({
  notification: {
    quietHours: { enabled: true, startMinute: 0, endMinute: 24 * 60 - 1 },
  },
});
const qhRes = isNotificationAllowed(qhActive, "nudges", "email", new Date("2026-04-30T12:00:00"));
check(
  "quiet hours active: returns quiet-hours reason",
  !qhRes.allowed && qhRes.reason === "quiet-hours",
);

// ── clock helpers ──
section("clock helpers");
check("formatMinuteAsClock(0) === 00:00", formatMinuteAsClock(0) === "00:00");
check("formatMinuteAsClock(1320) === 22:00", formatMinuteAsClock(1320) === "22:00");
check("parseClockToMinute('07:30') === 450", parseClockToMinute("07:30") === 450);
check("parseClockToMinute('25:00') clamps to 1439", parseClockToMinute("25:00") === 1439);

console.log("");
if (fail === 0) {
  console.log(`[pass] all preferences smoke assertions held (${pass}/${pass + fail})`);
  process.exit(0);
} else {
  console.log(`[fail] ${fail} of ${pass + fail} assertions failed`);
  process.exit(1);
}
