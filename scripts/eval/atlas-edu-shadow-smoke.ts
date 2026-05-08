/**
 * Phase 20 — shadow-eval pipeline smoke.
 *
 * Two sub-tests:
 *
 *   1. Pure-shape: agreement helper + serialization (delegated to
 *      `atlas-edu-dataset-builder-smoke.ts`; this script does a tiny
 *      sanity check too so it never reports green on a totally broken
 *      build).
 *
 *   2. DB + Modal failure-path: with the migration deployed and a live
 *      OpenAI key, register a throw-away `AtlasEduModelVersion`, run
 *      `runShadowEval()` against a single verifier fixture, and confirm
 *      the council side scored + the distilled side persisted with
 *      `errorMessage` populated (the stub Modal endpoint must fail).
 *      Cleans up its own rows.
 *
 * Skip conditions (cleanly, exit 0 with a printed manifest):
 *   - OPENAI_API_KEY missing.
 *   - Phase 20 migration not yet deployed (atlas_edu_model_versions
 *     table absent).
 *   - No verifier fixtures on disk.
 *
 * Run:
 *   npx tsx scripts/eval/atlas-edu-shadow-smoke.ts
 *
 * Exit codes:
 *   0 — all assertions held OR cleanly skipped
 *   1 — any assertion failed
 */

import { db } from "../../src/lib/db";
import { runShadowEval } from "../../src/lib/services/atlas-edu/shadow-eval";
import { outputAgreement } from "../../src/lib/services/atlas-edu/agreement";
import { loadFixtures } from "../../src/lib/eval/fixtures";

let failed = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`  ✗ ${msg}`);
    failed++;
  } else {
    console.log(`  ✓ ${msg}`);
  }
}

async function tableExists(): Promise<boolean> {
  try {
    await db.atlasEduModelVersion.count();
    return true;
  } catch {
    return false;
  }
}

async function main() {
  // ── pure shape ──────────────────────────────────────────────────────
  console.log("[outputAgreement]");
  assert(outputAgreement({ a: 1 }, { a: 1 }) === 1, "identical objects → 1");
  assert(outputAgreement({ a: 1 }, { a: 2 }) < 1, "different objects → <1");

  // ── skip gates ──────────────────────────────────────────────────────
  if (!process.env.OPENAI_API_KEY) {
    console.log("[skip] OPENAI_API_KEY not set — would-run fixtures:");
    const fixtures = loadFixtures("verifier");
    for (const fx of fixtures.slice(0, 4)) console.log(`  · ${fx.name}`);
    process.exit(failed === 0 ? 0 : 1);
  }
  if (!(await tableExists())) {
    console.log(
      "[skip] atlas_edu_model_versions table absent — apply Phase 20 migration first.",
    );
    process.exit(failed === 0 ? 0 : 1);
  }

  const fixtures = loadFixtures("verifier");
  if (fixtures.length === 0) {
    console.log("[skip] no verifier fixtures on disk.");
    process.exit(failed === 0 ? 0 : 1);
  }

  // Force the Modal client to fail by pointing it at a guaranteed-bad URL.
  // `getModalClient()` reads these at first construction — clearing the
  // singleton-cached client by setting a unique marker key avoids cross-
  // contamination if a previous run cached a real client in this process.
  process.env.MODAL_API_KEY = "stub-shadow-smoke";
  process.env.MODAL_ATLAS_EDU_ENDPOINT =
    "http://127.0.0.1:1/atlas-edu-shadow-smoke-no-server";
  // Drop any cached singleton from the global so a new bad-baseURL client
  // is constructed for this run.
  delete (globalThis as unknown as { modalAtlasEdu?: unknown }).modalAtlasEdu;

  // ── DB + Modal failure-path ─────────────────────────────────────────
  console.log("[register stub AtlasEduModelVersion]");
  const version = await db.atlasEduModelVersion.create({
    data: {
      name: `atlas-edu-shadow-smoke-${Date.now()}`,
      baseModel: "qwen-2.5-7b",
      trainingDataset: { totalExamples: 0, source: "shadow-smoke" },
      status: "READY",
    },
  });
  assert(!!version.id, "stub version row created");

  try {
    console.log("[runShadowEval — 1 verifier fixture]");
    const summary = await runShadowEval({
      modelVersionId: version.id,
      agentIds: ["verifier"],
      fixtures: { verifier: fixtures.slice(0, 1) },
      limit: 1,
    });

    assert(summary.fixturesRun === 1, "ran exactly 1 fixture");
    assert(summary.errorCount === 1, "distilled call against stub Modal failed");
    assert(
      summary.fixturesPassedDistilled === 0,
      "no distilled passes (stub Modal can't return)",
    );

    const persisted = await db.atlasEduShadowEvalRun.findMany({
      where: { modelVersionId: version.id },
    });
    assert(persisted.length === 1, "one shadow-eval row persisted");
    const row = persisted[0]!;
    assert(!!row.errorMessage, "row.errorMessage populated for the failure");
    assert(
      row.distilledOutput === null,
      "row.distilledOutput is null when distilled errored",
    );
    assert(
      row.councilOutput !== null,
      "row.councilOutput captured (council ran successfully)",
    );

    // Clean up.
    await db.atlasEduShadowEvalRun.deleteMany({
      where: { modelVersionId: version.id },
    });
  } finally {
    await db.atlasEduModelVersion.delete({ where: { id: version.id } }).catch(() => {
      /* best-effort cleanup */
    });
  }

  if (failed > 0) {
    console.error(`\n${failed} assertion(s) failed`);
    process.exit(1);
  }
  console.log("\nall ok");
  process.exit(0);
}

main().catch((err) => {
  console.error("[fatal]", err);
  process.exit(1);
});
