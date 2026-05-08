/**
 * Phase 20 — pure-function smoke for the Atlas-Edu-LM dataset-builder.
 *
 * The DB-walking parts of `buildTrainingDataset` are exercised against a
 * live Postgres in /ops + the API. This smoke asserts the deterministic
 * pieces:
 *   - `serializeTraceToJsonl` preserves messages and tool definitions
 *   - tool_calls + tool role messages survive the JSONL round-trip
 *   - `hashFraction` is deterministic + splits ~ uniformly
 *   - The split ratio approximately matches the configured ratios
 *
 * No DB. Run:
 *   npx tsx scripts/eval/atlas-edu-dataset-builder-smoke.ts
 *
 * Exit codes:
 *   0 — all assertions held
 *   1 — any assertion failed
 */

import {
  hashFraction,
  serializeTraceToJsonl,
} from "../../src/lib/services/atlas-edu/dataset-builder";
import { outputAgreement } from "../../src/lib/services/atlas-edu/agreement";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`  ✗ ${msg}`);
    failed++;
  } else {
    console.log(`  ✓ ${msg}`);
  }
}

// ── serializeTraceToJsonl ─────────────────────────────────────────────
{
  console.log("[serializeTraceToJsonl]");

  const traceWithTools = {
    messages: [
      { role: "system", content: "You are an examiner." },
      { role: "user", content: "Generate a question on linked lists." },
      {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "call_1",
            type: "function",
            function: {
              name: "retrieve_material",
              arguments: '{"query":"linked lists","topK":3}',
            },
          },
        ],
      },
      {
        role: "tool",
        tool_call_id: "call_1",
        content: '{"chunks":[{"id":"c1","materialTitle":"Lecture 4"}]}',
      },
      {
        role: "assistant",
        content: '{"questionText":"What is …","options":["…"]}',
      },
    ],
    toolDefinitions: [
      {
        type: "function",
        function: {
          name: "retrieve_material",
          description: "Retrieve relevant chunks of course material.",
          parameters: {
            type: "object",
            properties: {
              query: { type: "string" },
              topK: { type: "number" },
            },
            required: ["query"],
          },
        },
      },
    ],
  };

  const line = serializeTraceToJsonl(traceWithTools);
  const parsed = JSON.parse(line);

  assert(
    Array.isArray(parsed.messages) && parsed.messages.length === 5,
    "all 5 messages preserved",
  );
  assert(
    Array.isArray(parsed.tools) && parsed.tools.length === 1,
    "tools array attached when toolDefinitions non-empty",
  );
  assert(
    parsed.messages[2].tool_calls?.[0]?.function?.name === "retrieve_material",
    "assistant tool_calls preserved verbatim",
  );
  assert(
    parsed.messages[3].role === "tool" &&
      parsed.messages[3].tool_call_id === "call_1",
    "tool role + tool_call_id preserved",
  );
  assert(
    parsed.messages[4].content?.startsWith('{"questionText"'),
    "final assistant JSON output preserved",
  );
}

{
  console.log("[serializeTraceToJsonl — no tools]");
  const traceNoTools = {
    messages: [
      { role: "system", content: "You are a synthetic peer." },
      { role: "user", content: "What is recursion?" },
      { role: "assistant", content: '{"message":"…","kind":"question"}' },
    ],
    toolDefinitions: [],
  };
  const line = serializeTraceToJsonl(traceNoTools);
  const parsed = JSON.parse(line);
  assert(parsed.messages.length === 3, "messages preserved");
  assert(parsed.tools === undefined, "tools omitted when toolDefinitions is empty");
}

// ── hashFraction ──────────────────────────────────────────────────────
{
  console.log("[hashFraction]");
  const a = hashFraction("trace-id-1");
  const b = hashFraction("trace-id-1");
  assert(a === b, "deterministic for the same id");
  assert(a >= 0 && a < 1, "in [0, 1) range");

  // Distribution: across 10k random ids the val-set fraction at split=0.1
  // should be reasonably close to 10%.
  const N = 10_000;
  let valCount = 0;
  for (let i = 0; i < N; i++) {
    if (hashFraction(`trace-${i}`) < 0.1) valCount += 1;
  }
  const ratio = valCount / N;
  assert(
    ratio > 0.07 && ratio < 0.13,
    `90/10 split is ~10% (got ${(ratio * 100).toFixed(1)}%)`,
  );
}

// ── outputAgreement (round-trip + canonicalization) ───────────────────
{
  console.log("[outputAgreement — supporting helper]");
  const a = { kind: "question", message: "what does X mean?" };
  const b = { message: "what does X mean?", kind: "question" };
  assert(
    outputAgreement(a, b) === 1,
    "key order doesn't matter (canonicalize sorts keys)",
  );
  const c = { kind: "question", message: "totally different" };
  const ag = outputAgreement(a, c);
  assert(ag > 0 && ag < 1, `partial overlap ∈ (0,1) (got ${ag.toFixed(3)})`);
  const d = { kind: "comment", message: "" };
  const e = { kind: "question", message: "wholly unrelated tokens here" };
  assert(
    outputAgreement(d, e) < outputAgreement(a, b),
    "more divergent shapes get lower agreement",
  );
}

if (failed > 0) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log("\nall ok");
