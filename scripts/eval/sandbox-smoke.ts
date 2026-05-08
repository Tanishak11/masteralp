/**
 * Phase 18 — Sandbox smoke test.
 *
 * Loads fixtures from scripts/eval/data/fixtures/sandbox-smoke/*.json
 * (one per language). Runs them through `runStudentCode` and asserts
 * every test case passed.
 *
 * Gated on E2B_API_KEY — exits 0 with a skip message when the key is
 * unset (so PRs from forks don't break). Run locally:
 *
 *   npx tsx scripts/eval/sandbox-smoke.ts
 *
 * Exit codes:
 *   0 — every fixture's tests all passed (or skipped because no key)
 *   1 — any fixture had a failing test
 */

import fs from "node:fs";
import path from "node:path";
import { runStudentCode } from "../../src/lib/sandbox";
import type { SandboxLanguage, TestCase } from "../../src/lib/types/sandbox";

interface SmokeFixture {
  name: string;
  description?: string;
  language: SandboxLanguage;
  source: string;
  testCases: TestCase[];
}

const FIXTURE_DIR = path.join(__dirname, "data", "fixtures", "sandbox-smoke");

function loadFixtures(): SmokeFixture[] {
  if (!fs.existsSync(FIXTURE_DIR)) return [];
  return fs
    .readdirSync(FIXTURE_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, f), "utf8")));
}

async function main() {
  if (!process.env.E2B_API_KEY) {
    console.log("[skip] E2B_API_KEY not set; sandbox smoke disabled.");
    process.exit(0);
  }

  const fixtures = loadFixtures();
  if (fixtures.length === 0) {
    console.log("[skip] no fixtures at", FIXTURE_DIR);
    process.exit(0);
  }

  let allPassed = true;
  for (const fx of fixtures) {
    console.log(`[run] ${fx.name} (${fx.language})`);
    const result = await runStudentCode({
      language: fx.language,
      source: fx.source,
      testCases: fx.testCases,
      timeLimitMs: 30_000,
      persist: null,
    });
    const passed = result.testResults.filter((r) => r.passed).length;
    const total = result.testResults.length;
    const ok = result.status === "success" && passed === total;
    if (!ok) allPassed = false;
    console.log(
      `  [${ok ? "OK" : "FAIL"}] ${passed}/${total} passed · ${result.runtimeMs}ms · status=${result.status}`,
    );
    for (const r of result.testResults) {
      const tag = r.passed ? "✓" : "✗";
      console.log(
        `    ${tag} ${r.name}${r.errorMessage ? ` — ${r.errorMessage}` : ""}`,
      );
    }
  }

  process.exit(allPassed ? 0 : 1);
}

main().catch((err) => {
  console.error("[fatal]", err);
  process.exit(1);
});
