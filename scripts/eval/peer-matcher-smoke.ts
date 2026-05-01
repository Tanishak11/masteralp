/**
 * Phase 19 — pure-function smoke for the peer-matcher's deterministic
 * pieces (`canPair`, anonymous-label assignment, transcript scoring).
 *
 * No DB. The DB-touching wrappers (enqueueRealPeerRequest, tryPair,
 * gradeAndPersist) are exercised by integration tests / preview smoke
 * since they require a live Postgres.
 *
 * Run:
 *   npx tsx scripts/eval/peer-matcher-smoke.ts
 *
 * Exit codes:
 *   0 — all assertions held
 *   1 — any assertion failed
 */

import { canPair } from "../../src/lib/services/peer/matcher";
import { scoreTranscriptDeterministic } from "../../src/lib/services/peer/teach-back-grader";
import {
  anonymousLabelFor,
  type TranscriptMessage,
} from "../../src/lib/types/peer";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`  ✗ ${msg}`);
    failed++;
  } else {
    console.log(`  ✓ ${msg}`);
  }
}

const baseSession = {
  kind: "REAL" as const,
  status: "WAITING" as const,
  courseId: "co1",
  conceptId: "c1",
  participantIds: ["s1"],
};

// ── canPair ────────────────────────────────────────────────────────────
{
  console.log("[canPair]");
  assert(
    canPair(baseSession, { ...baseSession, participantIds: ["s2"] }) === true,
    "two waiters in same (course, concept) pair",
  );
  assert(
    canPair(baseSession, { ...baseSession, conceptId: "c2", participantIds: ["s2"] }) ===
      false,
    "different concept does not pair",
  );
  assert(
    canPair(baseSession, { ...baseSession, courseId: "co2", participantIds: ["s2"] }) ===
      false,
    "different course does not pair",
  );
  assert(
    canPair(baseSession, { ...baseSession, kind: "SYNTHETIC", participantIds: ["s2"] }) ===
      false,
    "SYNTHETIC never pairs with REAL",
  );
  assert(
    canPair(baseSession, { ...baseSession, status: "ACTIVE", participantIds: ["s2"] }) ===
      false,
    "non-WAITING does not pair",
  );
  assert(
    canPair(baseSession, baseSession) === false,
    "self-pair (overlapping participantIds) rejected",
  );
  assert(
    canPair(
      { ...baseSession, courseId: null, conceptId: null },
      { ...baseSession, courseId: null, conceptId: null, participantIds: ["s2"] },
    ) === true,
    "two unscoped (null/null) waiters pair",
  );
  assert(
    canPair(
      { ...baseSession, courseId: null },
      { ...baseSession, courseId: "co1", participantIds: ["s2"] },
    ) === false,
    "null courseId vs concrete courseId does not pair",
  );
}

// ── anonymousLabelFor ──────────────────────────────────────────────────
{
  console.log("[anonymousLabelFor]");
  const ids = ["uA", "uB"];
  assert(anonymousLabelFor(ids, "uA") === "Student A", "first participant → A");
  assert(anonymousLabelFor(ids, "uB") === "Student B", "second participant → B");
  assert(
    anonymousLabelFor(ids, "uC") === "Observer",
    "non-participant → Observer",
  );
  assert(
    anonymousLabelFor(["uA"], "uA") === "Student A",
    "single participant → A",
  );
}

// ── scoreTranscriptDeterministic ───────────────────────────────────────
{
  console.log("[scoreTranscriptDeterministic - balanced]");
  const transcript: TranscriptMessage[] = [
    { role: "student", authorId: "uA", ts: "t1", text: "OK so the chain rule says we differentiate the outer and multiply by the inner derivative." },
    { role: "peer", authorId: "uB", ts: "t2", text: "wait — why outer first? what's special about that order?" },
    { role: "student", authorId: "uA", ts: "t3", text: "Because we treat the inner function as one variable, then handle its rate of change separately." },
    { role: "peer", authorId: "uB", ts: "t4", text: "got it. so for sin(x^2) we do cos(x^2) times 2x?" },
    { role: "student", authorId: "uA", ts: "t5", text: "Exactly that. Outer derivative cos, inner derivative 2x." },
  ];
  const scores = scoreTranscriptDeterministic({
    sessionId: "s1",
    participantIds: ["uA", "uB"],
    conceptId: "chain-rule",
    transcript,
  });
  assert("uA" in scores && "uB" in scores, "scores both real participants");
  assert(scores["uA"].score > 0 && scores["uA"].score <= 1, "uA score in [0, 1]");
  assert(
    scores["uA"].criteria.length === 3,
    "three criteria per participant",
  );
}

{
  console.log("[scoreTranscriptDeterministic - synthetic excluded]");
  const transcript: TranscriptMessage[] = [
    { role: "student", authorId: "uA", ts: "t1", text: "Some answer." },
    { role: "peer", authorId: "synthetic-peer", ts: "t2", text: "Why?" },
    { role: "student", authorId: "uA", ts: "t3", text: "Because reasons." },
  ];
  const scores = scoreTranscriptDeterministic({
    sessionId: "s2",
    participantIds: ["uA", "synthetic-peer"],
    conceptId: "x",
    transcript,
  });
  assert("uA" in scores, "real participant scored");
  assert(
    !("synthetic-peer" in scores),
    "synthetic-peer is NOT scored",
  );
}

{
  console.log("[scoreTranscriptDeterministic - empty]");
  const scores = scoreTranscriptDeterministic({
    sessionId: "s3",
    participantIds: [],
    conceptId: null,
    transcript: [],
  });
  assert(Object.keys(scores).length === 0, "empty inputs → empty scores");
}

if (failed > 0) {
  console.error(`\n[fail] ${failed} assertion(s) failed`);
  process.exit(1);
}
console.log("\n[pass] all peer-matcher smoke assertions held");
process.exit(0);
