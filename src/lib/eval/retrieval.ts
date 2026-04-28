import fs from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import {
  retrieveChunks,
  type RetrievalOptions,
  type RetrievedChunk,
} from "@/lib/services/retrieval";

// ───────────────────────────────────────────────────────────────────────────
//  Phase 12 Pillar 2 — Retrieval eval harness.
//
//  Used by:
//    • the weekly retrieval-tune optimizer (calls runRetrievalEval()
//      programmatically with an injected weight bag per trial)
//    • scripts/eval/retrieval-snapshot.ts (CLI wrapper for dev runs)
//
//  Fixtures live at scripts/eval/data/fixtures/retrieval/*.json. They
//  reference real `materialIds` in the DB — see the README in that dir
//  for the seeding contract. The harness skips a fixture gracefully
//  when none of its materials exist (no false-fail when the fixture
//  course hasn't been seeded yet).
// ───────────────────────────────────────────────────────────────────────────

export type RetrievalFixture = {
  name: string;
  description?: string;
  query: string;
  materialIds: string[];
  audience?: "student" | "professor";
  topicHints?: string[];
  conceptHints?: string[];
  preferLabels?: string[];
  topK?: number;
  /// Set of chunk ids that should appear in the top-K result.
  goldChunkIds: string[];
  /// Optional override for the userId the retriever sees. Defaults to a
  /// synthetic test id.
  userId?: string;
};

export type RetrievalFixtureResult = {
  fixture: string;
  passed: boolean;
  /// goldChunkIds that landed in top-K.
  recoveredCount: number;
  goldCount: number;
  /// recoveredCount / goldCount (0 when goldCount == 0).
  recallAtK: number;
  /// Top-K chunk ids actually returned (truncated for log readability).
  topKIds: string[];
  failures: string[];
  durationMs: number;
};

export type RetrievalEvalResult = {
  n: number;
  passes: number;
  meanRecallAtK: number;
  perFixture: RetrievalFixtureResult[];
};

const FIXTURE_ROOT = path.join(
  process.cwd(),
  "scripts",
  "eval",
  "data",
  "fixtures",
  "retrieval",
);

export function loadRetrievalFixtures(): RetrievalFixture[] {
  if (!fs.existsSync(FIXTURE_ROOT)) return [];
  return fs
    .readdirSync(FIXTURE_ROOT)
    .filter((f) => f.endsWith(".json"))
    .map(
      (f) =>
        JSON.parse(fs.readFileSync(path.join(FIXTURE_ROOT, f), "utf8")) as RetrievalFixture,
    );
}

async function replayFixture(
  fx: RetrievalFixture,
): Promise<RetrievalFixtureResult> {
  const t0 = Date.now();
  const topK = fx.topK ?? 10;
  const failures: string[] = [];

  // Sanity-check that the fixture's materials exist. Missing materials
  // means the fixture course hasn't been seeded — not a retrieval bug.
  const realMaterialCount = await db.material.count({
    where: { id: { in: fx.materialIds } },
  });
  if (realMaterialCount === 0) {
    return {
      fixture: fx.name,
      passed: false,
      recoveredCount: 0,
      goldCount: fx.goldChunkIds.length,
      recallAtK: 0,
      topKIds: [],
      failures: [
        `none of fixture.materialIds (${fx.materialIds.length}) exist in DB; seed fixture course first`,
      ],
      durationMs: Date.now() - t0,
    };
  }

  const opts: RetrievalOptions = {
    materialIds: fx.materialIds,
    query: fx.query,
    topicHints: fx.topicHints,
    conceptHints: fx.conceptHints,
    preferLabels: fx.preferLabels,
    topK,
    userId: fx.userId ?? "eval-retrieval-user",
    audience: fx.audience ?? "student",
    includeUnmatched: false,
  };

  let chunks: RetrievedChunk[] = [];
  try {
    chunks = await retrieveChunks(opts);
  } catch (err) {
    return {
      fixture: fx.name,
      passed: false,
      recoveredCount: 0,
      goldCount: fx.goldChunkIds.length,
      recallAtK: 0,
      topKIds: [],
      failures: [
        `retrieveChunks threw: ${err instanceof Error ? err.message : String(err)}`,
      ],
      durationMs: Date.now() - t0,
    };
  }

  const topKIds = chunks.slice(0, topK).map((c) => c.id);
  const topKSet = new Set(topKIds);
  const recovered = fx.goldChunkIds.filter((id) => topKSet.has(id));
  const recallAtK =
    fx.goldChunkIds.length > 0 ? recovered.length / fx.goldChunkIds.length : 0;

  if (fx.goldChunkIds.length === 0) {
    failures.push("fixture goldChunkIds is empty — cannot evaluate");
  } else if (recovered.length === 0) {
    failures.push(
      `0 / ${fx.goldChunkIds.length} gold chunks in top-${topK}; got [${topKIds.slice(0, 5).join(",")}…]`,
    );
  } else if (recovered.length < fx.goldChunkIds.length) {
    failures.push(
      `${recovered.length} / ${fx.goldChunkIds.length} gold chunks recalled (recall@${topK}=${recallAtK.toFixed(2)})`,
    );
  }

  return {
    fixture: fx.name,
    passed: failures.length === 0,
    recoveredCount: recovered.length,
    goldCount: fx.goldChunkIds.length,
    recallAtK,
    topKIds: topKIds.slice(0, 10),
    failures,
    durationMs: Date.now() - t0,
  };
}

export async function runRetrievalEval(
  fixtures: RetrievalFixture[] = loadRetrievalFixtures(),
): Promise<RetrievalEvalResult> {
  const perFixture: RetrievalFixtureResult[] = [];
  for (const fx of fixtures) {
    perFixture.push(await replayFixture(fx));
  }
  const passes = perFixture.filter((r) => r.passed).length;
  const meanRecall =
    perFixture.length > 0
      ? perFixture.reduce((acc, r) => acc + r.recallAtK, 0) / perFixture.length
      : 0;
  return {
    n: perFixture.length,
    passes,
    meanRecallAtK: meanRecall,
    perFixture,
  };
}
