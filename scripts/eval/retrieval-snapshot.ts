/**
 * Retrieval Snapshot Eval — Phase 12b CLI wrapper.
 *
 * Loads fixtures from scripts/eval/data/fixtures/retrieval/*.json and
 * replays each through the v2+cosine ranker under the *active*
 * RetrievalWeights row. Used for ad-hoc dev runs; the weekly tuner
 * imports the same machinery directly from src/lib/eval/retrieval.
 *
 * Run: `pnpm tsx scripts/eval/retrieval-snapshot.ts`
 *
 * Exit codes:
 *   0 — all fixtures pass OR no fixtures found OR no materials seeded
 *   1 — any fixture's gold chunks miss top-K
 */

import {
  loadRetrievalFixtures,
  runRetrievalEval,
} from "../../src/lib/eval/retrieval";

async function main(): Promise<number> {
  const fixtures = loadRetrievalFixtures();
  if (fixtures.length === 0) {
    console.warn(
      "[retrieval-eval] no fixtures found; see scripts/eval/data/fixtures/retrieval/README.md for seeding.",
    );
    return 0;
  }
  const result = await runRetrievalEval(fixtures);
  for (const f of result.perFixture) {
    if (f.passed) {
      console.log(
        `✓ ${f.fixture.padEnd(36)} recall@K=${(f.recallAtK * 100).toFixed(0)}% (${f.recoveredCount}/${f.goldCount}) ${f.durationMs}ms`,
      );
    } else {
      console.error(`✗ ${f.fixture.padEnd(36)} ${f.durationMs}ms`);
      for (const m of f.failures) console.error(`     - ${m}`);
    }
  }
  console.log(
    `\n[retrieval-eval] ${result.passes}/${result.n} fixtures passed; mean recall@K=${(result.meanRecallAtK * 100).toFixed(1)}%`,
  );
  return result.passes === result.n ? 0 : 1;
}

if (require.main === module) {
  main()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error("[retrieval-eval] fatal:", err);
      process.exit(1);
    });
}
