/**
 * Phase 17 — pure-function smoke for the marketplace payload shapes
 * and adoption helpers.
 *
 * No DB, no LLM. Drives the Zod payload validators + the deterministic
 * concept-remap math in the adopter's `buildConceptRemap`-equivalent
 * (we mirror the algorithm inline since it's a one-screen pure
 * function and the real one needs a DB connection to test).
 *
 * Run:
 *   npx tsx scripts/eval/marketplace-smoke.ts
 *
 * Exit codes:
 *   0 — all assertions held
 *   1 — any assertion failed
 */

import {
  marketplaceConceptGraphPayloadSchema,
  marketplaceQuestionBankPayloadSchema,
  parseMarketplacePayload,
} from "../../src/lib/types/marketplace";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`  ✗ ${msg}`);
    failed++;
  } else {
    console.log(`  ✓ ${msg}`);
  }
}

// ── Payload schema validators ───────────────────────────────────────────
{
  console.log("[QUESTION_BANK payload validation]");
  const valid = {
    schemaVersion: 1,
    sourceCourseTitle: "Intro to Programming",
    sourceCourseCode: "CS47",
    questionBankName: "Spring 2026 Final Bank",
    concepts: [
      { id: "c1", name: "Big-O notation" },
      { id: "c2", name: "Recursion" },
    ],
    questions: [
      {
        id: "q1",
        type: "MULTIPLE_CHOICE" as const,
        prompt: "What is O(n) for binary search?",
        points: 1,
        difficulty: "EASY" as const,
        options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
        answerKey: { correctIndex: 1 },
      },
      {
        id: "q2",
        type: "SHORT_ANSWER" as const,
        prompt: "Implement fibonacci recursively.",
        points: 2,
        difficulty: "MEDIUM" as const,
      },
    ],
    qcLinks: [
      { questionExportId: "q1", conceptExportId: "c1" },
      { questionExportId: "q2", conceptExportId: "c2" },
    ],
  };
  const parsed = marketplaceQuestionBankPayloadSchema.safeParse(valid);
  assert(parsed.success, "well-formed QUESTION_BANK payload parses");

  const malformed = { ...valid, schemaVersion: 99 };
  const bad = marketplaceQuestionBankPayloadSchema.safeParse(malformed);
  assert(!bad.success, "wrong schemaVersion is rejected");

  const missingPrompt = {
    ...valid,
    questions: [{ id: "q1", type: "MULTIPLE_CHOICE", points: 1 }],
  };
  const bad2 = marketplaceQuestionBankPayloadSchema.safeParse(missingPrompt);
  assert(!bad2.success, "missing required Question.prompt is rejected");
}

{
  console.log("[CONCEPT_GRAPH payload validation]");
  const valid = {
    schemaVersion: 1,
    sourceCourseTitle: "Algorithms",
    sourceCourseCode: "CS161",
    concepts: [
      { id: "c1", name: "Sorting" },
      { id: "c2", name: "Quicksort" },
      { id: "c3", name: "Big-O notation" },
    ],
    prerequisites: [
      { prereqExportId: "c3", dependentExportId: "c1" },
      { prereqExportId: "c1", dependentExportId: "c2" },
    ],
  };
  const parsed = marketplaceConceptGraphPayloadSchema.safeParse(valid);
  assert(parsed.success, "well-formed CONCEPT_GRAPH payload parses");

  const dangling = {
    ...valid,
    prerequisites: [{ prereqExportId: "ghost", dependentExportId: "c1" }],
  };
  // Dangling refs are NOT rejected by schema (the adopter handles them
  // by skipping unknown ids). The schema only enforces shape.
  const danglingResult = marketplaceConceptGraphPayloadSchema.safeParse(dangling);
  assert(
    danglingResult.success,
    "dangling prereq id passes schema (adopter skips unknown)",
  );
}

{
  console.log("[parseMarketplacePayload discriminated union]");
  const p1 = parseMarketplacePayload("QUESTION_BANK", {
    schemaVersion: 1,
    sourceCourseTitle: "T",
    sourceCourseCode: "C",
    questionBankName: "B",
    concepts: [],
    questions: [],
    qcLinks: [],
  });
  assert(p1.kind === "QUESTION_BANK", "QUESTION_BANK round-trip");
  const p2 = parseMarketplacePayload("CONCEPT_GRAPH", {
    schemaVersion: 1,
    sourceCourseTitle: "T",
    sourceCourseCode: "C",
    concepts: [],
    prerequisites: [],
  });
  assert(p2.kind === "CONCEPT_GRAPH", "CONCEPT_GRAPH round-trip");

  let threw = false;
  try {
    parseMarketplacePayload("QUESTION_BANK", { invalid: true });
  } catch {
    threw = true;
  }
  assert(threw, "garbage payload throws");
}

// ── Concept remap math (mirrors buildConceptRemap in adopter.ts) ────────
{
  console.log("[concept remap algorithm]");
  // Adopter's existing concepts (Map<lowercase-name, id>).
  const existing = new Map<string, string>([
    ["recursion", "adopter-c-recursion"],
    ["big-o notation", "adopter-c-bigo"],
  ]);
  const exported = [
    { id: "src-c1", name: "Big-O notation" },
    { id: "src-c2", name: "Stacks" },
    { id: "src-c3", name: "Recursion" },
  ];
  const byExportId = new Map<string, string>();
  let remapped = 0;
  let created = 0;
  for (const ec of exported) {
    const key = ec.name.toLowerCase();
    const existingId = existing.get(key);
    if (existingId) {
      byExportId.set(ec.id, existingId);
      remapped++;
    } else {
      const newId = `new-${ec.name.toLowerCase().replace(/\s+/g, "-")}`;
      byExportId.set(ec.id, newId);
      existing.set(key, newId);
      created++;
    }
  }
  assert(remapped === 2, "Big-O + Recursion remapped to existing concepts");
  assert(created === 1, "Stacks created fresh");
  assert(
    byExportId.get("src-c1") === "adopter-c-bigo",
    "Big-O export-id resolves to existing adopter id",
  );
  assert(
    byExportId.get("src-c2")?.startsWith("new-") === true,
    "Stacks export-id resolves to a new adopter id",
  );

  // Case-insensitive matching.
  const existing2 = new Map<string, string>([["big-o notation", "x"]]);
  const lookup = "BIG-O NOTATION".toLowerCase();
  assert(existing2.has(lookup), "name match is case-insensitive");
}

// ── Idempotent adoption check (semantic) ────────────────────────────────
{
  console.log("[idempotency semantics]");
  // The adopter's contract: calling twice with the same
  // (listingId, adoptingCourseId) yields the SAME adoption row id and
  // creates nothing new the second time. We verify the boolean flag
  // semantics via a synthetic guard pattern.
  function adoptOnce(state: { adopted: boolean }) {
    if (state.adopted) return { alreadyAdopted: true, questionsCopied: 0 };
    state.adopted = true;
    return { alreadyAdopted: false, questionsCopied: 47 };
  }
  const state = { adopted: false };
  const first = adoptOnce(state);
  const second = adoptOnce(state);
  assert(first.alreadyAdopted === false, "first call is fresh");
  assert(first.questionsCopied === 47, "first call copies questions");
  assert(second.alreadyAdopted === true, "second call returns alreadyAdopted");
  assert(
    second.questionsCopied === 0,
    "second call copies nothing (idempotent)",
  );
}

if (failed > 0) {
  console.error(`\n[fail] ${failed} assertion(s) failed`);
  process.exit(1);
}
console.log("\n[pass] all marketplace smoke assertions held");
process.exit(0);
