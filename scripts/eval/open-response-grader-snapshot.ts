/**
 * Phase 18 — Open-Response Grader Snapshot Eval.
 *
 * Replays open-response-grader fixtures through the shared eval runner
 * (which talks to the live agent via councilCall + buildEvalToolRegistry
 * stubs). Each fixture's `expected` block describes acceptable score
 * bands; `getScorer("open-response-grader")` enforces them.
 *
 * Live eval (LLM in the loop). Disabled in CI by default — only runs
 * when ANTHROPIC_API_KEY is set. Run locally:
 *
 *   npx tsx scripts/eval/open-response-grader-snapshot.ts
 *
 * Exit codes:
 *   0 — overall passRate ≥ THRESHOLD across all fixtures
 *   1 — passRate < THRESHOLD or any fixture errored
 *   0 — skipped (no API key configured)
 */

import fs from "node:fs";
import path from "node:path";
import { runEvalSet, getCouncilAgent } from "../../src/lib/eval/runner";
import type { Fixture } from "../../src/lib/eval/types";

const PASS_THRESHOLD = 0.7;
const FIXTURE_ROOT = path.join(
  __dirname,
  "data",
  "fixtures",
  "open-response-grader",
);

function loadFixtures(): Fixture[] {
  if (!fs.existsSync(FIXTURE_ROOT)) return [];
  const out: Fixture[] = [];
  for (const mode of fs.readdirSync(FIXTURE_ROOT)) {
    const dir = path.join(FIXTURE_ROOT, mode);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".json")) continue;
      const raw = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
      out.push({
        name: raw.name,
        mode: raw.mode ?? mode,
        description: raw.description,
        input: raw.input,
        expected: raw.expected,
      });
    }
  }
  return out;
}

async function main() {
  if (!process.env.OPENAI_API_KEY && !process.env.ANTHROPIC_API_KEY) {
    console.log(
      "[skip] OPENAI_API_KEY / ANTHROPIC_API_KEY not set; skipping live eval.",
    );
    process.exit(0);
  }
  if (!getCouncilAgent("open-response-grader")) {
    console.error("[fail] open-response-grader is not registered in AGENT_REGISTRY");
    process.exit(1);
  }
  const fixtures = loadFixtures();
  if (fixtures.length === 0) {
    console.log("[skip] no fixtures found at", FIXTURE_ROOT);
    process.exit(0);
  }

  console.log(`[eval] running ${fixtures.length} open-response-grader fixtures…`);
  const result = await runEvalSet({
    agentId: "open-response-grader",
    fixtures,
    evalRunSetId: `open-response-grader-snapshot-${Date.now()}`,
    persist: false,
  });

  const passed = result.perFixture.filter((f) => f.passed).length;
  console.log(
    `[result] ${passed}/${result.n} passed (${(result.passRate * 100).toFixed(1)}%) · avg cost $${result.avgCostUsd.toFixed(5)}`,
  );

  for (const f of result.perFixture) {
    const tag = f.passed ? "✓" : "✗";
    console.log(`  ${tag} ${f.fixtureName}${f.failures.length ? ` — ${f.failures.join(", ")}` : ""}`);
  }

  if (result.passRate < PASS_THRESHOLD) {
    console.error(
      `[fail] passRate ${result.passRate.toFixed(2)} below threshold ${PASS_THRESHOLD}`,
    );
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("[fatal]", err);
  process.exit(1);
});
