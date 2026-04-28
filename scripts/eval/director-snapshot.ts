/**
 * Director Snapshot Eval — Phase 1 entry.
 *
 * Replays a fixture event stream through the Director's pure-function path
 * (state.ts + triggers.ts) without touching the network or DB, then asserts
 * shape invariants on the resulting working memory + replan decisions.
 *
 * This is the offline component of the eval harness — fast, deterministic,
 * runnable from CI on every PR. The "with-LLM" component (a small set of
 * journeys that actually call the planner and assert against gold plans)
 * lives in director-snapshot-live.ts and runs on a slower cadence with a
 * fixed model pin.
 *
 * Run: `pnpm tsx scripts/eval/director-snapshot.ts`
 * CI:  exits non-zero on any failure.
 */

import fs from "node:fs";
import path from "node:path";
import {
  applySignalToWorkingMemory,
  evaluate,
  type TriggerDecision,
} from "../../src/lib/agents/director/triggers";
import {
  EMPTY_DIGEST,
  SEED_WORKING_MEMORY,
  type WorkingMemory,
} from "../../src/lib/agents/director/state";
import type { LearningEventType } from "../../src/generated/prisma/enums";

type FixtureEvent = {
  type: LearningEventType;
  payload?: Record<string, unknown>;
  ts?: string;
};

type Fixture = {
  name: string;
  description?: string;
  /// When true, the Director starts with no working memory (simulating a
  /// brand-new student/course pairing). The first event's evaluate() call
  /// will see workingMemory = null and must produce a COLD_START replan.
  startUnseeded?: boolean;
  events: FixtureEvent[];
  expected: {
    finalConsecutiveCorrect?: number;
    finalConsecutiveWrong?: number;
    minBestActionEstMinutes?: number;
    allowedKinds?: string[];
    minToolCalls?: number;
    expectAtLeastOneReplan?: boolean;
    expectColdStartFirst?: boolean;
  };
};

type Result = {
  fixture: string;
  passed: boolean;
  failures: string[];
  finalWorkingMemory: WorkingMemory;
  decisions: TriggerDecision[];
};

function replayFixture(fx: Fixture): Result {
  const failures: string[] = [];
  const decisions: TriggerDecision[] = [];
  // When startUnseeded is set, the first evaluate() call sees null working
  // memory (matching prod semantics for a brand-new student/course pair).
  // The seed is materialized only after the first decision so subsequent
  // applySignalToWorkingMemory calls have something to work with.
  let wm: WorkingMemory | null = fx.startUnseeded
    ? null
    : { ...SEED_WORKING_MEMORY, signalDigest: { ...EMPTY_DIGEST } };

  // Walk each event through evaluate() then applySignalToWorkingMemory().
  fx.events.forEach((ev, i) => {
    const decision = evaluate({
      eventType: ev.type,
      payload: ev.payload ?? null,
      workingMemory: wm,
    });
    decisions.push(decision);
    if (!wm) {
      // Simulate the seed that would happen in the runner after a
      // COLD_START replan; subsequent events update from a real WM.
      wm = { ...SEED_WORKING_MEMORY, signalDigest: { ...EMPTY_DIGEST } };
    }
    wm = applySignalToWorkingMemory({
      workingMemory: wm,
      eventType: ev.type,
      payload: ev.payload ?? null,
      eventId: `evt-${i}`,
      at: ev.ts ? new Date(ev.ts) : new Date(),
    });
  });

  // Coerce non-null for the rest of the assertions.
  if (!wm) {
    wm = { ...SEED_WORKING_MEMORY, signalDigest: { ...EMPTY_DIGEST } };
  }

  // Assert expectations.
  const exp = fx.expected;
  if (
    exp.finalConsecutiveCorrect !== undefined &&
    wm.signalDigest.consecutiveCorrect !== exp.finalConsecutiveCorrect
  ) {
    failures.push(
      `expected consecutiveCorrect=${exp.finalConsecutiveCorrect}, got ${wm.signalDigest.consecutiveCorrect}`,
    );
  }
  if (
    exp.finalConsecutiveWrong !== undefined &&
    wm.signalDigest.consecutiveWrong !== exp.finalConsecutiveWrong
  ) {
    failures.push(
      `expected consecutiveWrong=${exp.finalConsecutiveWrong}, got ${wm.signalDigest.consecutiveWrong}`,
    );
  }
  if (exp.expectAtLeastOneReplan) {
    const anyReplan = decisions.some((d) => d.kind === "replan");
    if (!anyReplan) {
      failures.push("expected at least one REPLAN decision; got none");
    }
  }
  if (exp.expectColdStartFirst) {
    const first = decisions[0];
    if (!first || first.kind !== "replan" || first.trigger !== "COLD_START") {
      failures.push(
        `expected first decision to be COLD_START replan; got ${first ? `${first.kind}${first.kind === "replan" ? `:${first.trigger}` : ""}` : "no decisions"}`,
      );
    }
  }

  return {
    fixture: fx.name,
    passed: failures.length === 0,
    failures,
    finalWorkingMemory: wm,
    decisions,
  };
}

function loadFixtures(dir: string): Fixture[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as Fixture);
}

function main(): number {
  const fxDir = path.join(__dirname, "data", "fixtures");
  const fixtures = loadFixtures(fxDir);
  if (fixtures.length === 0) {
    console.warn("[eval] no fixtures found in", fxDir);
    return 0;
  }

  let totalFailed = 0;
  for (const fx of fixtures) {
    const r = replayFixture(fx);
    if (r.passed) {
      console.log(`✓ ${r.fixture}`);
    } else {
      totalFailed++;
      console.error(`✗ ${r.fixture}`);
      r.failures.forEach((m) => console.error(`    - ${m}`));
    }
  }

  const status = totalFailed === 0 ? "PASS" : "FAIL";
  console.log(`\n[eval] ${status} (${fixtures.length - totalFailed}/${fixtures.length})`);
  return totalFailed === 0 ? 0 : 1;
}

// Allow direct invocation via tsx; otherwise export for programmatic use.
if (require.main === module) {
  process.exit(main());
}

export { replayFixture, loadFixtures };
