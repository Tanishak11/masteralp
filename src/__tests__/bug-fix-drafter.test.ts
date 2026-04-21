import { describe, it, expect, vi, beforeEach } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import {
  proposeFix,
  validateProposal,
  analyzeDiff,
  BugFixValidationError,
  MAX_FILES_PER_PROPOSAL,
  MAX_CHANGED_LINES_PER_FILE,
  MAX_HUNKS_PER_FILE,
  type BugFixProposal,
} from "@/lib/services/bug-fix-drafter";
import type { AIProvider } from "@/lib/ai/provider";

function makeProvider(response: unknown): AIProvider {
  const text = typeof response === "string" ? response : JSON.stringify(response);
  return {
    generateText: vi.fn().mockResolvedValue(text),
    generateExplanation: vi.fn(),
    generatePracticeQuestions: vi.fn(),
    generateTeacherSummary: vi.fn(),
  } as unknown as AIProvider;
}

async function makeRepoRoot() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "masteralp-bug-test-"));
  await fs.mkdir(path.join(dir, "src", "app"), { recursive: true });
  return dir;
}

/**
 * Build a valid unified diff that changes a single line in `filePath`.
 * The file must already exist in the repo with the given original content.
 */
function oneLineDiff(filePath: string, oldLine: string, newLine: string, before: string[], after: string[]): string {
  const lines: string[] = [];
  lines.push(`--- a/${filePath}`);
  lines.push(`+++ b/${filePath}`);
  const oldStart = before.length > 0 ? 1 : 1;
  const oldCount = before.length + 1 + after.length;
  const newCount = before.length + 1 + after.length;
  lines.push(`@@ -${oldStart},${oldCount} +${oldStart},${newCount} @@`);
  for (const b of before) lines.push(` ${b}`);
  lines.push(`-${oldLine}`);
  lines.push(`+${newLine}`);
  for (const a of after) lines.push(` ${a}`);
  return lines.join("\n") + "\n";
}

const baseBug = {
  id: "bug-1",
  title: "Typo in login copy",
  description: "The login page says 'Sing in' instead of 'Sign in'.",
  priority: "LOW" as const,
  aiSummary: "Typo on login page",
  pageUrl: "https://masteralp.example/login",
  route: "/login",
  category: "ui",
};

describe("analyzeDiff", () => {
  it("counts added, removed, and hunks from a well-formed diff", () => {
    const diff = [
      "--- a/x.ts",
      "+++ b/x.ts",
      "@@ -1,3 +1,3 @@",
      " context",
      "-old",
      "+new",
      " context",
      "",
    ].join("\n");
    const { added, removed, hunks } = analyzeDiff(diff);
    expect(added).toBe(1);
    expect(removed).toBe(1);
    expect(hunks).toBe(1);
  });

  it("counts multiple hunks and multiple lines", () => {
    const diff = [
      "--- a/x.ts",
      "+++ b/x.ts",
      "@@ -1,3 +1,4 @@",
      " a",
      "-b",
      "+B1",
      "+B2",
      " c",
      "@@ -10,2 +11,1 @@",
      " z",
      "-y",
      "",
    ].join("\n");
    const { added, removed, hunks } = analyzeDiff(diff);
    expect(added).toBe(2);
    expect(removed).toBe(2);
    expect(hunks).toBe(2);
  });
});

describe("proposeFix — unified-diff format", () => {
  beforeEach(() => {
    delete process.env.BUG_DRAFT_PR_MAX_PRIORITY;
  });

  async function seedFile(repoRoot: string, filePath: string, contents: string) {
    const abs = path.join(repoRoot, filePath);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, contents);
  }

  it("accepts a valid single-line typo diff and applies it", async () => {
    const repoRoot = await makeRepoRoot();
    const filePath = "src/app/greeting.tsx";
    const original = "line-a\nexport const msg = 'Sing in';\nline-c\n";
    await seedFile(repoRoot, filePath, original);

    const diff = oneLineDiff(
      filePath,
      "export const msg = 'Sing in';",
      "export const msg = 'Sign in';",
      ["line-a"],
      ["line-c"],
    );

    const provider = makeProvider({
      rationale: "Fix typo",
      changes: [{ path: filePath, unifiedDiff: diff }],
    });

    const proposal = await proposeFix(baseBug, { provider, repoRoot });
    expect(proposal.changes).toHaveLength(1);
    expect(proposal.changes[0].stats.added).toBe(1);
    expect(proposal.changes[0].stats.removed).toBe(1);
    expect(proposal.changes[0].stats.hunks).toBe(1);
    expect(proposal.changes[0].newContent).toContain("Sign in");
    expect(proposal.changes[0].newContent).not.toContain("Sing in");
    expect(proposal.changes[0].originalContent).toBe(original);
  });

  it("rejects a diff that doesn't apply cleanly", async () => {
    const repoRoot = await makeRepoRoot();
    const filePath = "src/app/greeting.tsx";
    await seedFile(repoRoot, filePath, "something entirely different\n");

    const diff = oneLineDiff(
      filePath,
      "export const msg = 'Sing in';",
      "export const msg = 'Sign in';",
      ["line-a"],
      ["line-c"],
    );

    const provider = makeProvider({
      rationale: "Fix typo",
      changes: [{ path: filePath, unifiedDiff: diff }],
    });

    await expect(
      proposeFix(baseBug, { provider, repoRoot }),
    ).rejects.toMatchObject({ code: "DIFF_APPLY_FAILED" });
  });

  it("rejects empty / malformed diffs", async () => {
    const provider = makeProvider({
      rationale: "x",
      changes: [{ path: "src/app/x.tsx", unifiedDiff: "not a diff" }],
    });
    await expect(
      proposeFix(baseBug, { provider, repoRoot: await makeRepoRoot() }),
    ).rejects.toMatchObject({ code: "DIFF_MALFORMED" });
  });

  it("enforces priority gate (HIGH rejected by default)", async () => {
    const provider = makeProvider({ rationale: "x", changes: [] });
    await expect(
      proposeFix({ ...baseBug, priority: "HIGH" }, { provider, repoRoot: await makeRepoRoot() }),
    ).rejects.toMatchObject({ code: "PRIORITY_TOO_HIGH" });
  });

  it("enforces denylist", async () => {
    const repoRoot = await makeRepoRoot();
    await seedFile(repoRoot, "src/lib/auth.config.ts", "old\n");
    const diff = oneLineDiff("src/lib/auth.config.ts", "old", "new", [], []);
    const provider = makeProvider({
      rationale: "x",
      changes: [{ path: "src/lib/auth.config.ts", unifiedDiff: diff }],
    });
    await expect(
      proposeFix(baseBug, { provider, repoRoot }),
    ).rejects.toMatchObject({ code: "DENYLISTED_PATH" });
  });

  it("enforces path-escape guard", async () => {
    const diff = oneLineDiff("../etc/passwd", "a", "b", [], []);
    const provider = makeProvider({
      rationale: "x",
      changes: [{ path: "../etc/passwd", unifiedDiff: diff }],
    });
    await expect(
      proposeFix(baseBug, { provider, repoRoot: await makeRepoRoot() }),
    ).rejects.toMatchObject({ code: "PATH_OUTSIDE_REPO" });
  });

  it("enforces max files", async () => {
    const tooMany = Array.from({ length: MAX_FILES_PER_PROPOSAL + 1 }, (_, i) => ({
      path: `src/app/${i}.tsx`,
      unifiedDiff: oneLineDiff(`src/app/${i}.tsx`, "a", "b", [], []),
    }));
    const provider = makeProvider({ rationale: "x", changes: tooMany });
    await expect(
      proposeFix(baseBug, { provider, repoRoot: await makeRepoRoot() }),
    ).rejects.toMatchObject({ code: "TOO_MANY_FILES" });
  });

  it("enforces max changed lines per file", async () => {
    const repoRoot = await makeRepoRoot();
    const filePath = "src/app/big.tsx";
    const original = Array.from({ length: 400 }, (_, i) => `line ${i}`).join("\n") + "\n";
    await seedFile(repoRoot, filePath, original);

    // Build a diff that changes 250 lines — each "change" is -old +new
    const hunkLines: string[] = [];
    for (let i = 0; i < MAX_CHANGED_LINES_PER_FILE / 2 + 10; i++) {
      hunkLines.push(`-line ${i}`);
      hunkLines.push(`+line ${i}-changed`);
    }
    const diff = [
      `--- a/${filePath}`,
      `+++ b/${filePath}`,
      `@@ -1,${MAX_CHANGED_LINES_PER_FILE / 2 + 10} +1,${MAX_CHANGED_LINES_PER_FILE / 2 + 10} @@`,
      ...hunkLines,
      "",
    ].join("\n");

    const provider = makeProvider({
      rationale: "x",
      changes: [{ path: filePath, unifiedDiff: diff }],
    });
    await expect(
      proposeFix(baseBug, { provider, repoRoot }),
    ).rejects.toMatchObject({ code: "DIFF_TOO_LARGE" });
  });

  it("enforces max hunks per file", async () => {
    const repoRoot = await makeRepoRoot();
    const filePath = "src/app/many.tsx";
    const lines = Array.from({ length: 200 }, (_, i) => `line ${i}`);
    await seedFile(repoRoot, filePath, lines.join("\n") + "\n");

    // Build MAX_HUNKS_PER_FILE + 1 hunks, each changing one line
    const hunks: string[] = [];
    for (let i = 0; i <= MAX_HUNKS_PER_FILE; i++) {
      const start = i * 20 + 1;
      hunks.push(`@@ -${start},1 +${start},1 @@`);
      hunks.push(`-line ${start - 1}`);
      hunks.push(`+line ${start - 1}-x`);
    }
    const diff = [`--- a/${filePath}`, `+++ b/${filePath}`, ...hunks, ""].join("\n");

    const provider = makeProvider({
      rationale: "x",
      changes: [{ path: filePath, unifiedDiff: diff }],
    });
    await expect(
      proposeFix(baseBug, { provider, repoRoot }),
    ).rejects.toMatchObject({ code: "TOO_MANY_HUNKS" });
  });

  it("rejects empty proposals", async () => {
    const provider = makeProvider({ rationale: "no changes", changes: [] });
    await expect(
      proposeFix(baseBug, { provider, repoRoot: await makeRepoRoot() }),
    ).rejects.toMatchObject({ code: "EMPTY_PROPOSAL" });
  });

  it("rejects non-JSON responses", async () => {
    const provider = makeProvider("sorry Dave");
    await expect(
      proposeFix(baseBug, { provider, repoRoot: await makeRepoRoot() }),
    ).rejects.toMatchObject({ code: "PROVIDER_FAILED" });
  });
});

describe("validateProposal (pr-open re-check)", () => {
  const mkProposal = (overrides: Partial<BugFixProposal> = {}): BugFixProposal => ({
    rationale: "x",
    changes: [
      {
        path: "src/app/x.tsx",
        unifiedDiff: "--- a/x\n+++ b/x\n@@ -1,1 +1,1 @@\n-a\n+b\n",
        originalContent: "a\n",
        newContent: "b\n",
        stats: { added: 1, removed: 1, hunks: 1 },
      },
    ],
    generatedAt: new Date().toISOString(),
    ...overrides,
  });

  it("passes a clean LOW-priority proposal", () => {
    expect(() => validateProposal(mkProposal(), { bugPriority: "LOW" })).not.toThrow();
  });

  it("re-blocks denylisted paths", () => {
    const p = mkProposal({
      changes: [
        {
          path: "prisma/schema.prisma",
          unifiedDiff: "",
          originalContent: null,
          newContent: "",
          stats: { added: 0, removed: 0, hunks: 0 },
        },
      ],
    });
    expect(() => validateProposal(p, { bugPriority: "LOW" })).toThrow(BugFixValidationError);
  });

  it("re-blocks priority if raised after proposal was saved", () => {
    expect(() => validateProposal(mkProposal(), { bugPriority: "HIGH" })).toThrow(/PRIORITY_TOO_HIGH|not allowed/);
  });

  it("re-blocks diffs that grew too large", () => {
    const p = mkProposal({
      changes: [
        {
          path: "src/app/x.tsx",
          unifiedDiff: "",
          originalContent: null,
          newContent: "",
          stats: { added: 300, removed: 0, hunks: 1 },
        },
      ],
    });
    expect(() => validateProposal(p, { bugPriority: "LOW" })).toThrow(BugFixValidationError);
  });
});
