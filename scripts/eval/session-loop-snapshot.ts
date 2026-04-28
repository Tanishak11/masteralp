/**
 * Session-Loop Snapshot Eval — Phase 2 entry.
 *
 * Tests the in-session decision heuristic in pure-function isolation.
 * No DB, no LLM, no orchestrator. Asserts the heuristic returns the
 * correct intervention for canonical edge cases and null for happy paths.
 *
 * Run: `pnpm tsx scripts/eval/session-loop-snapshot.ts`
 */

import {
  evaluateInSessionHeuristic,
  type SessionDecisionInput,
} from "../../src/lib/agents/director/session-loop";

type Case = {
  name: string;
  input: SessionDecisionInput;
  expected: { chosenPhase: string | null; agent?: string };
};

const cases: Case[] = [
  {
    name: "happy-path-no-intervention",
    input: {
      sessionId: "s1",
      afterQuestionId: "q1",
      consecutiveCorrect: 1,
      consecutiveWrong: 0,
      rescueCount: 0,
      nextDefaultPhase: "GUIDED_PRACTICE",
      lastTimeMs: 12_000,
    },
    expected: { chosenPhase: null },
  },
  {
    name: "abort-after-3-rescues",
    input: {
      sessionId: "s2",
      afterQuestionId: "q9",
      consecutiveCorrect: 0,
      consecutiveWrong: 1,
      rescueCount: 3,
      nextDefaultPhase: "RESCUE",
      lastTimeMs: 25_000,
    },
    expected: { chosenPhase: "ABORT", agent: "heuristic" },
  },
  {
    name: "branch-on-4-consecutive-wrong",
    input: {
      sessionId: "s3",
      afterQuestionId: "q4",
      consecutiveCorrect: 0,
      consecutiveWrong: 4,
      rescueCount: 1,
      nextDefaultPhase: "GUIDED_PRACTICE",
      lastTimeMs: 18_000,
    },
    expected: { chosenPhase: "BRANCH_TO_PREREQ", agent: "heuristic" },
  },
  {
    name: "deepen-when-streak-fast-on-scaffold",
    input: {
      sessionId: "s4",
      afterQuestionId: "q5",
      consecutiveCorrect: 5,
      consecutiveWrong: 0,
      rescueCount: 0,
      nextDefaultPhase: "GUIDED_PRACTICE",
      lastTimeMs: 5_500,
    },
    expected: { chosenPhase: "DEEPEN", agent: "heuristic" },
  },
  {
    name: "no-deepen-when-streak-slow",
    input: {
      sessionId: "s5",
      afterQuestionId: "q5",
      consecutiveCorrect: 5,
      consecutiveWrong: 0,
      rescueCount: 0,
      nextDefaultPhase: "GUIDED_PRACTICE",
      lastTimeMs: 30_000,
    },
    expected: { chosenPhase: null },
  },
  {
    name: "no-deepen-on-non-scaffold-phase",
    input: {
      sessionId: "s6",
      afterQuestionId: "q5",
      consecutiveCorrect: 6,
      consecutiveWrong: 0,
      rescueCount: 0,
      nextDefaultPhase: "BOSS_CHECK",
      lastTimeMs: 5_000,
    },
    expected: { chosenPhase: null },
  },
];

function main(): number {
  let failed = 0;
  for (const c of cases) {
    const decision = evaluateInSessionHeuristic(c.input);
    const got = decision?.chosenPhase ?? null;
    if (got !== c.expected.chosenPhase) {
      failed++;
      console.error(
        `✗ ${c.name}: expected ${c.expected.chosenPhase}, got ${got}`,
      );
      continue;
    }
    if (
      c.expected.agent &&
      decision &&
      !decision.agentsCalled.includes(c.expected.agent)
    ) {
      failed++;
      console.error(
        `✗ ${c.name}: expected agent ${c.expected.agent}, got ${decision.agentsCalled.join(",")}`,
      );
      continue;
    }
    console.log(`✓ ${c.name}`);
  }
  console.log(`\n[session-loop eval] ${failed === 0 ? "PASS" : "FAIL"} (${cases.length - failed}/${cases.length})`);
  return failed === 0 ? 0 : 1;
}

if (require.main === module) {
  process.exit(main());
}
