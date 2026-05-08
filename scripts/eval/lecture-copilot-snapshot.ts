/**
 * Phase 14 — Lecture Copilot snapshot eval. Same pattern as the
 * Phase 13 + 18 snapshots: replays fixtures through the shared eval
 * runner, scores via `getScorer("lecture-copilot")`.
 *
 * Skipped without an API key. Run locally:
 *   npx tsx scripts/eval/lecture-copilot-snapshot.ts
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
  "lecture-copilot",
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
  if (!getCouncilAgent("lecture-copilot")) {
    console.error("[fail] lecture-copilot not in AGENT_REGISTRY");
    process.exit(1);
  }
  const fixtures = loadFixtures();
  if (fixtures.length === 0) {
    console.log("[skip] no fixtures at", FIXTURE_ROOT);
    process.exit(0);
  }

  console.log(`[eval] ${fixtures.length} lecture-copilot fixtures…`);
  const result = await runEvalSet({
    agentId: "lecture-copilot",
    fixtures,
    evalRunSetId: `lecture-copilot-snapshot-${Date.now()}`,
    persist: false,
  });

  const passed = result.perFixture.filter((f) => f.passed).length;
  console.log(
    `[result] ${passed}/${result.n} passed (${(result.passRate * 100).toFixed(1)}%) · avg cost $${result.avgCostUsd.toFixed(5)}`,
  );
  for (const f of result.perFixture) {
    const tag = f.passed ? "✓" : "✗";
    console.log(
      `  ${tag} ${f.fixtureName}${f.failures.length ? ` — ${f.failures.join(", ")}` : ""}`,
    );
  }
  if (result.passRate < PASS_THRESHOLD) {
    console.error(
      `[fail] passRate ${result.passRate.toFixed(2)} < threshold ${PASS_THRESHOLD}`,
    );
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("[fatal]", err);
  process.exit(1);
});
