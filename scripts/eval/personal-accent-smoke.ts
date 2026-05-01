/**
 * UX Wave 8 — Personal accent smoke.
 *
 * Verifies determinism + range bounds of the generative branding
 * helpers. Same userId always produces the same accent; salt suffix
 * shifts hue meaningfully; saturation modulation stays in range.
 */

import {
  computePersonalAccent,
  accentGradient,
  suggestedHues,
} from "../../src/lib/services/branding/personal-accent";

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

console.log("[determinism]");
const a = computePersonalAccent("user_abc");
const b = computePersonalAccent("user_abc");
check("same userId → same hue", a.hue === b.hue);
check("same userId → same saturation", a.saturation === b.saturation);
check("same userId → same css", a.css === b.css);

console.log("[salt suffix]");
const c = computePersonalAccent("user_abc", { saltSuffix: "shuffle1" });
check("salt suffix shifts the result", a.css !== c.css);

console.log("[range]");
check(
  "hue ∈ [0,360)",
  a.hue >= 0 && a.hue < 360,
);
check(
  "saturation ∈ [0.06, 0.32]",
  a.saturation >= 0.06 && a.saturation <= 0.32,
);
check(
  "lightness ∈ [0.65, 0.78)",
  a.lightness >= 0.65 && a.lightness < 0.78,
);

console.log("[fingerprint modulation]");
const fp = computePersonalAccent("user_abc", {
  fingerprint: { minutesPerDay: 240, streakLength: 365 },
});
check(
  "intensive studier saturation > base saturation",
  fp.saturation > a.saturation,
);
check(
  "modulation stays clamped at 0.32",
  fp.saturation <= 0.32,
);

console.log("[gradient + suggestions]");
const grad = accentGradient(a);
check("gradient is a CSS linear-gradient", grad.startsWith("linear-gradient("));
const hues = suggestedHues("user_abc", 6);
check("suggestedHues returns N=6", hues.length === 6);
check(
  "all suggested hues are integer strings",
  hues.every((h) => /^\d{1,3}$/.test(h)),
);

console.log("[different users]");
const x = computePersonalAccent("alpha");
const y = computePersonalAccent("beta");
check("different users → different css", x.css !== y.css);

console.log("");
if (fail === 0) {
  console.log(`[pass] all personal-accent smoke assertions held (${pass}/${pass + fail})`);
  process.exit(0);
} else {
  console.log(`[fail] ${fail} of ${pass + fail} assertions failed`);
  process.exit(1);
}
