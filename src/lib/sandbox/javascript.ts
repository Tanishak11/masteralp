/**
 * Phase 18 — JavaScript language adapter.
 *
 * Writes the student source as `/tmp/student.mjs` and a harness as
 * `/tmp/runner.mjs`. The harness dynamically imports `./student.mjs`,
 * iterates the test spec on stdin, and emits a single JSON line on
 * stdout. Same shape as the Python adapter.
 */

import type { LanguageAdapter } from "./types";

const HARNESS_SOURCE = `// Phase 18 JS test harness — emits one JSON line on stdout.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const spec = JSON.parse(readFileSync(0, "utf8") || "{}");
const testCases = spec.testCases || [];

const results = [];
let fatal = null;
let student = null;

try {
  student = await import("file:///tmp/student.mjs");
} catch (e) {
  fatal = String(e && e.message ? e.message : e);
}

for (const tc of testCases) {
  const name = tc.name || "unnamed";
  const entrypoint = tc.entrypoint || null;
  const args = tc.args || [];
  const expectedStdout = tc.expectedStdout ?? null;
  const hasExpectedReturn = Object.prototype.hasOwnProperty.call(tc, "expectedReturn") && tc.expectedReturn !== null;
  const expectedReturn = hasExpectedReturn ? tc.expectedReturn : null;
  const timeoutMs = tc.timeoutMs || spec.perCaseTimeoutMs || 5000;

  if (fatal) {
    results.push({
      name,
      passed: false,
      expected: hasExpectedReturn ? JSON.stringify(expectedReturn) : expectedStdout,
      actual: null,
      runtimeMs: 0,
      errorMessage: fatal,
    });
    continue;
  }

  const started = Date.now();
  let actual = null;
  let errorMessage = null;
  try {
    if (entrypoint) {
      const fn = student[entrypoint];
      if (typeof fn !== "function") {
        throw new Error("entrypoint '" + entrypoint + "' is not exported as a function");
      }
      const value = await Promise.race([
        Promise.resolve(fn(...args)),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("test timed out after " + timeoutMs + "ms")), timeoutMs),
        ),
      ]);
      actual = value;
    } else {
      // stdin-driven: re-run via node subprocess for isolation.
      const stdinText = tc.stdin || "";
      const proc = spawnSync("node", ["/tmp/student.mjs"], {
        input: stdinText,
        encoding: "utf8",
        timeout: timeoutMs,
      });
      if (proc.error) throw proc.error;
      actual = proc.stdout || "";
    }
  } catch (e) {
    errorMessage = String(e && e.message ? e.message : e);
  }

  const runtimeMs = Date.now() - started;
  let passed;
  let actualSerialized = null;
  let expectedSerialized;

  if (errorMessage !== null) {
    passed = false;
    expectedSerialized = hasExpectedReturn ? JSON.stringify(expectedReturn) : expectedStdout;
  } else if (hasExpectedReturn) {
    passed = JSON.stringify(actual) === JSON.stringify(expectedReturn);
    try {
      actualSerialized = JSON.stringify(actual);
    } catch {
      actualSerialized = String(actual);
    }
    expectedSerialized = JSON.stringify(expectedReturn);
  } else {
    const normalizedActual = String(actual ?? "").replace(/\\s+$/, "");
    const normalizedExpected = String(expectedStdout ?? "").replace(/\\s+$/, "");
    passed = normalizedActual === normalizedExpected;
    actualSerialized = normalizedActual;
    expectedSerialized = expectedStdout;
  }

  results.push({
    name,
    passed,
    expected: expectedSerialized,
    actual: actualSerialized,
    runtimeMs,
    errorMessage,
  });
}

process.stdout.write(JSON.stringify({ results }) + "\\n");
`;

export const javascriptAdapter: LanguageAdapter = {
  language: "javascript",
  studentFilename: "/tmp/student.mjs",
  harnessFilename: "/tmp/runner.mjs",
  harnessSource: HARNESS_SOURCE,
  runCommand: (harnessPath) => `node ${harnessPath} < /tmp/test-spec.json`,
  bootstrapCommand: "",
};
