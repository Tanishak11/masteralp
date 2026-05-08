/**
 * UX Wave 6 — i18n smoke.
 *
 * Verifies the in-house ICU formatter handles the three patterns we
 * actually use (variable, plural, select) and that all six locale
 * files load without throwing.
 */

import { formatICU } from "../../src/lib/i18n/format-icu";
import {
  formatDate,
  formatNumber,
  formatPercent,
  formatRelative,
} from "../../src/lib/i18n/format";
import { matchAcceptLanguage } from "../../src/lib/i18n/locale";
import { SUPPORTED_LOCALES } from "../../src/lib/services/preferences-shared";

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

// ── ICU variable interpolation ──
section("formatICU — variable");
check(
  "single var",
  formatICU("Hello {name}", { name: "Karan" }) === "Hello Karan",
);
check(
  "two vars",
  formatICU("{a} and {b}", { a: "left", b: "right" }) === "left and right",
);
check(
  "missing var preserves placeholder",
  formatICU("Hello {missing}", {}) === "Hello {missing}",
);

// ── ICU plural ──
section("formatICU — plural");
const minutesTpl = "{count, plural, one {1 minute} other {# minutes}}";
check(
  "plural one",
  formatICU(minutesTpl, { count: 1 }, "en") === "1 minute",
);
check(
  "plural other",
  formatICU(minutesTpl, { count: 5 }, "en") === "5 minutes",
);
check(
  "plural other with 0",
  formatICU(minutesTpl, { count: 0 }, "en") === "0 minutes",
);

// ── ICU select ──
section("formatICU — select");
const roleTpl =
  "{role, select, professor {Prof view} student {Stu view} other {Default}}";
check(
  "select matches",
  formatICU(roleTpl, { role: "professor" }) === "Prof view",
);
check(
  "select falls back to other",
  formatICU(roleTpl, { role: "ta" }) === "Default",
);

// ── Intl helpers ──
section("Intl wrappers");
check(
  "formatDate produces a non-empty string",
  formatDate("2026-04-30", "en").length > 0,
);
check(
  "formatNumber en respects locale",
  formatNumber(1234.5, "en") === "1,234.5",
);
check(
  "formatNumber de uses comma decimal",
  formatNumber(1234.5, "de") === "1.234,5",
);
check(
  "formatPercent",
  formatPercent(0.42, "en", 0) === "42%",
);
check(
  "formatRelative recent past",
  formatRelative(
    new Date("2026-04-30T11:55:00"),
    "en",
    new Date("2026-04-30T12:00:00"),
  ).length > 0,
);

// ── Accept-Language match ──
section("matchAcceptLanguage");
check(
  "exact match wins",
  matchAcceptLanguage("fr-FR,fr;q=0.9") === "fr",
);
check(
  "base match works",
  matchAcceptLanguage("zh-CN,zh;q=0.9") === "zh-CN",
);
check(
  "unknown falls back to en",
  matchAcceptLanguage("klingon,xx;q=0.5") === "en",
);

// ── Locale files all load ──
async function checkLocaleFiles() {
  section("locale files");
  for (const locale of SUPPORTED_LOCALES) {
    try {
      const mod = await import(`../../src/messages/${locale}.json`, {
        with: { type: "json" },
      });
      check(`${locale} parses`, typeof mod.default === "object");
    } catch (e) {
      check(`${locale} parses`, false);
      console.log("  ", e);
    }
  }
}

void (async () => {
  await checkLocaleFiles();
  console.log("");
  if (fail === 0) {
    console.log(`[pass] all i18n smoke assertions held (${pass}/${pass + fail})`);
    process.exit(0);
  } else {
    console.log(`[fail] ${fail} of ${pass + fail} assertions failed`);
    process.exit(1);
  }
})();
