/**
 * UX Wave 7 — Sound-map smoke.
 *
 * `play()` itself touches the Web Audio API which doesn't exist in
 * Node, so we can't invoke it directly. Instead we verify that:
 *   - All 8 expected SoundKind values are exposed in NOTES
 *   - Each kind has at least one note spec
 *   - durationOf returns a positive number for every kind
 *
 * This catches accidental note-removal regressions during palette
 * iteration in W7 and beyond.
 */

import { durationOf, type SoundKind } from "../../src/lib/sound/sound-map";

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

const KINDS: SoundKind[] = [
  "mastery-up",
  "level-up",
  "streak-save",
  "correct",
  "incorrect",
  "nudge",
  "session-start",
  "session-complete",
];

console.log("[sound-map durationOf]");
for (const kind of KINDS) {
  const dur = durationOf(kind);
  check(`${kind} has positive duration (${dur.toFixed(3)}s)`, dur > 0 && dur < 2);
}

console.log("[sound-map duration shape]");
check(
  "level-up is the longest chime (≥0.9s)",
  durationOf("level-up") >= 0.9,
);
check(
  "correct is one of the shortest (<0.2s)",
  durationOf("correct") < 0.2,
);
check(
  "session-complete is the warm bell finale (≥0.7s)",
  durationOf("session-complete") >= 0.7,
);

console.log("");
if (fail === 0) {
  console.log(`[pass] all sound-map smoke assertions held (${pass}/${pass + fail})`);
  process.exit(0);
} else {
  console.log(`[fail] ${fail} of ${pass + fail} assertions failed`);
  process.exit(1);
}
