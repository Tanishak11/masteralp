/**
 * Adaptive Test Snapshot Eval — Phase 9 entry to the eval harness.
 *
 * Pure simulation: synthetic students drawn from a known ability
 * distribution take adaptive tests over a synthetic bank. Asserts:
 *
 *   - Mean items served < ITEM_CAP (controller respects the cap, but
 *     the real check is "does the selector converge before the cap?")
 *   - Max items served ≤ ITEM_CAP (hard cap honored)
 *   - Mean ability MAE ≤ fixture-specific threshold
 *
 * Determinism: each fixture pins a seed for `mulberry32`. Run:
 *   `pnpm tsx scripts/eval/adaptive-test-snapshot.ts`
 */

import fs from "node:fs";
import path from "node:path";
import {
  estimateAbility,
  prob2pl,
  type IRTItem,
  type IRTResponse,
} from "../../src/lib/services/irt";

type Fixture = {
  name: string;
  description?: string;
  studentCount: number;
  bankSize: number;
  studentAbilityMean: number;
  studentAbilityStd: number;
  bankBMin: number;
  bankBMax: number;
  bankAMin: number;
  bankAMax: number;
  seed: number;
  maxMeanItems: number;
  maxMAE: number;
};

const TARGET_SE = 0.3;
const ITEM_CAP = 12;

// ─── PRNG + helpers ─────────────────────────────────────────────────────────

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussRandom(rng: () => number): number {
  const u = Math.max(1e-12, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function generateBank(
  size: number,
  bRange: [number, number],
  aRange: [number, number],
  rng: () => number,
): IRTItem[] {
  const bank: IRTItem[] = [];
  for (let i = 0; i < size; i++) {
    const b = bRange[0] + (bRange[1] - bRange[0]) * rng();
    const a = aRange[0] + (aRange[1] - aRange[0]) * rng();
    bank.push({ a, b });
  }
  return bank;
}

// ─── Single-student adaptive run ───────────────────────────────────────────

function simulateStudent(
  trueTheta: number,
  bank: IRTItem[],
  rng: () => number,
): { itemsServed: number; thetaHat: number; se: number } {
  const responses: IRTResponse[] = [];
  const usedIdx = new Set<number>();
  let theta = 0;
  let se = Infinity;

  for (let n = 0; n < ITEM_CAP; n++) {
    let bestIdx = -1;
    let bestInfo = -Infinity;
    for (let i = 0; i < bank.length; i++) {
      if (usedIdx.has(i)) continue;
      const item = bank[i];
      const p = prob2pl(theta, item.a, item.b);
      const info = item.a * item.a * p * (1 - p);
      if (info > bestInfo) {
        bestInfo = info;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    const chosen = bank[bestIdx];
    usedIdx.add(bestIdx);

    const pCorrect = prob2pl(trueTheta, chosen.a, chosen.b);
    const isCorrect = rng() < pCorrect;
    responses.push({ ...chosen, isCorrect });

    const result = estimateAbility(responses, theta);
    theta = result.theta;
    se = result.se;

    if (se <= TARGET_SE) break;
  }
  return { itemsServed: responses.length, thetaHat: theta, se };
}

// ─── Per-fixture eval ──────────────────────────────────────────────────────

type Result = {
  fixture: string;
  passed: boolean;
  failures: string[];
  stats: {
    meanItems: number;
    maxItems: number;
    meanMAE: number;
    medianMAE: number;
    abandonedCount: number;
  };
};

function evalFixture(fx: Fixture): Result {
  const rng = mulberry32(fx.seed);
  const bank = generateBank(
    fx.bankSize,
    [fx.bankBMin, fx.bankBMax],
    [fx.bankAMin, fx.bankAMax],
    rng,
  );

  const itemCounts: number[] = [];
  const errors: number[] = [];
  let abandoned = 0;
  for (let i = 0; i < fx.studentCount; i++) {
    const trueTheta =
      fx.studentAbilityMean + fx.studentAbilityStd * gaussRandom(rng);
    const result = simulateStudent(trueTheta, bank, rng);
    itemCounts.push(result.itemsServed);
    if (result.itemsServed === 0) abandoned++;
    errors.push(Math.abs(result.thetaHat - trueTheta));
  }

  const meanItems = mean(itemCounts);
  const maxItems = Math.max(...itemCounts);
  const meanMAE = mean(errors);
  const medianMAE = median(errors);

  const failures: string[] = [];
  if (meanItems > fx.maxMeanItems) {
    failures.push(
      `mean items served ${meanItems.toFixed(2)} > maxMeanItems ${fx.maxMeanItems}`,
    );
  }
  if (maxItems > ITEM_CAP) {
    failures.push(`max items served ${maxItems} exceeds ITEM_CAP ${ITEM_CAP}`);
  }
  if (meanMAE > fx.maxMAE) {
    failures.push(
      `mean ability MAE ${meanMAE.toFixed(3)} > maxMAE ${fx.maxMAE}`,
    );
  }

  return {
    fixture: fx.name,
    passed: failures.length === 0,
    failures,
    stats: { meanItems, maxItems, meanMAE, medianMAE, abandonedCount: abandoned },
  };
}

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}
function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

// ─── Driver ─────────────────────────────────────────────────────────────────

function loadFixtures(dir: string): Fixture[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as Fixture);
}

function main(): number {
  const fxDir = path.join(__dirname, "data", "fixtures", "adaptive-test");
  const fixtures = loadFixtures(fxDir);
  if (fixtures.length === 0) {
    console.warn("[adaptive-test] no fixtures found in", fxDir);
    return 0;
  }

  let totalFailed = 0;
  for (const fx of fixtures) {
    const r = evalFixture(fx);
    if (r.passed) {
      console.log(
        `\u2713 ${r.fixture} \u2014 mean=${r.stats.meanItems.toFixed(2)} items, MAE=${r.stats.meanMAE.toFixed(3)} logits, max=${r.stats.maxItems}`,
      );
    } else {
      totalFailed++;
      console.error(`\u2717 ${r.fixture}`);
      r.failures.forEach((m) => console.error(`    - ${m}`));
    }
  }
  const status = totalFailed === 0 ? "PASS" : "FAIL";
  console.log(
    `\n[adaptive-test] ${status} (${fixtures.length - totalFailed}/${fixtures.length})`,
  );
  return totalFailed === 0 ? 0 : 1;
}

if (require.main === module) {
  process.exit(main());
}

export { evalFixture, simulateStudent, generateBank, mulberry32, gaussRandom };
