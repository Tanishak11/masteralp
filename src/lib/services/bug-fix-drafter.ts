import fs from "node:fs/promises";
import path from "node:path";
import { parsePatch } from "diff";
import type { StructuredPatch, StructuredPatchHunk } from "diff";
import { logger } from "@/lib/logger";
import { getAIProvider } from "@/lib/ai/provider";
import type { AIProvider } from "@/lib/ai/provider";

/**
 * Bug-fix drafter — unified-diff edition.
 *
 * Ask the AI to return a unified diff per file (not full file contents).
 * This makes it physically impossible for the model to rewrite lines
 * outside the hunks: we parse the diff, validate it, apply it against
 * the REMOTE main file (authoritative source of truth), and only then
 * commit the result. The model can't silently drop half the file.
 *
 * Guardrails (enforced at propose AND pr-open time):
 *  - Priority must be ≤ BUG_DRAFT_PR_MAX_PRIORITY (default LOW).
 *  - ≤ MAX_FILES_PER_PROPOSAL files.
 *  - ≤ MAX_CHANGED_LINES_PER_FILE (sum of added + removed).
 *  - ≤ MAX_HUNKS_PER_FILE.
 *  - Denylist: auth / schema / middleware / env / migrations.
 *  - Every diff must apply cleanly against the current base file.
 */

const DEFAULT_DENYLIST: RegExp[] = [
  /^prisma\/schema\.prisma$/,
  /^src\/lib\/auth(\..*|\/.*)?$/,
  /^middleware\.ts$/,
  /^src\/middleware\.ts$/,
  /^src\/app\/api\/auth\//,
  /^\.env/,
  /^scripts\/migrate\.sh$/,
];

export const MAX_FILES_PER_PROPOSAL = 3;
export const MAX_CHANGED_LINES_PER_FILE = 200;
export const MAX_HUNKS_PER_FILE = 8;

export interface BugFixInput {
  id: string;
  title: string;
  description: string;
  priority: "HIGH" | "MEDIUM" | "LOW" | null;
  aiSummary: string | null;
  pageUrl: string;
  route: string | null;
  category: string | null;
}

export interface BugFixChange {
  path: string;
  unifiedDiff: string;
  originalContent: string | null;
  newContent: string;
  stats: { added: number; removed: number; hunks: number };
}

export interface BugFixProposal {
  rationale: string;
  changes: BugFixChange[];
  generatedAt: string;
}

export class BugFixValidationError extends Error {
  constructor(
    public code:
      | "PRIORITY_TOO_HIGH"
      | "TOO_MANY_FILES"
      | "DIFF_TOO_LARGE"
      | "TOO_MANY_HUNKS"
      | "DENYLISTED_PATH"
      | "PROVIDER_FAILED"
      | "EMPTY_PROPOSAL"
      | "PATH_OUTSIDE_REPO"
      | "DIFF_APPLY_FAILED"
      | "DIFF_MALFORMED",
    message: string,
  ) {
    super(message);
    this.name = "BugFixValidationError";
  }
}

function maxAllowedPriority(): "HIGH" | "MEDIUM" | "LOW" {
  const env = process.env.BUG_DRAFT_PR_MAX_PRIORITY;
  if (env === "HIGH" || env === "MEDIUM" || env === "LOW") return env;
  return "LOW";
}

function isPriorityAllowed(priority: BugFixInput["priority"]): boolean {
  const max = maxAllowedPriority();
  const order = { HIGH: 2, MEDIUM: 1, LOW: 0 };
  if (!priority) return false;
  return order[priority] <= order[max];
}

function isPathDenylisted(p: string): boolean {
  const normalized = p.replace(/^[./\\]+/, "").replace(/\\/g, "/");
  return DEFAULT_DENYLIST.some((rx) => rx.test(normalized));
}

function isPathInsideRepo(repoRoot: string, p: string): boolean {
  const normalized = p.replace(/\\/g, "/");
  if (normalized.startsWith("/")) return false;
  if (normalized.includes("..")) return false;
  const abs = path.resolve(repoRoot, normalized);
  const rootAbs = path.resolve(repoRoot);
  return abs.startsWith(rootAbs + path.sep) || abs === rootAbs;
}

/**
 * Sanitize an LLM-produced unified diff before parsing.
 *
 * LLMs consistently make two formatting errors:
 *   1. Context lines are emitted without the required leading space, e.g.
 *      "  some code" instead of "   some code" — parsePatch rejects these.
 *   2. Hunk-header line counts (@@ -a,b +c,d @@) don't match the actual
 *      number of body lines the model produced.
 *
 * We:
 *   - Prepend a space to any hunk body line that doesn't already start
 *     with `+`, `-`, ` `, or `\` (no-newline marker).
 *   - Recompute the `b` / `d` counts from the sanitized body.
 *
 * Safety: the subsequent `applyPatch` call is the actual authority. If the
 * sanitizer guesses wrong, the apply will fail and we reject with
 * DIFF_APPLY_FAILED — no risk of shipping a mangled patch.
 */
export function sanitizeDiff(diff: string): string {
  const lines = diff.split("\n");
  const out: string[] = [];
  let inHunk = false;
  let hunkBodyStart = -1; // index into `out` of the @@ header currently being built
  let oldCount = 0;
  let newCount = 0;
  let oldStart = 0;
  let newStart = 0;

  const flushHunk = () => {
    if (hunkBodyStart < 0) return;
    out[hunkBodyStart] = `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`;
    hunkBodyStart = -1;
  };

  for (const line of lines) {
    const hunkHeaderMatch = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunkHeaderMatch) {
      flushHunk();
      oldStart = Number(hunkHeaderMatch[1]);
      newStart = Number(hunkHeaderMatch[2]);
      oldCount = 0;
      newCount = 0;
      hunkBodyStart = out.length;
      out.push(""); // placeholder — rewritten in flushHunk
      inHunk = true;
      continue;
    }
    if (!inHunk || line.startsWith("---") || line.startsWith("+++")) {
      out.push(line);
      continue;
    }
    // Hunk body: classify the line.
    const first = line[0];
    if (first === "+") {
      out.push(line);
      newCount++;
    } else if (first === "-") {
      out.push(line);
      oldCount++;
    } else if (first === " ") {
      out.push(line);
      oldCount++;
      newCount++;
    } else if (first === "\\") {
      // "\ No newline at end of file" marker — pass through unchanged.
      out.push(line);
    } else if (line === "") {
      // Blank line — treat as context (LLMs sometimes drop the leading space on blank context).
      out.push(" ");
      oldCount++;
      newCount++;
    } else {
      // Any other leading char: assume context line missing the leading space.
      out.push(" " + line);
      oldCount++;
      newCount++;
    }
  }
  flushHunk();
  return out.join("\n");
}

/** Parse & measure a unified diff. Does not apply. */
export function analyzeDiff(diff: string): {
  parsed: StructuredPatch[];
  added: number;
  removed: number;
  hunks: number;
  sanitized: string;
} {
  const sanitized = sanitizeDiff(diff);
  const parsed = parsePatch(sanitized);
  let added = 0;
  let removed = 0;
  let hunks = 0;
  for (const p of parsed) {
    for (const h of p.hunks) {
      hunks++;
      for (const line of h.lines) {
        if (line.startsWith("+") && !line.startsWith("+++")) added++;
        else if (line.startsWith("-") && !line.startsWith("---")) removed++;
      }
    }
  }
  return { parsed, added, removed, hunks, sanitized };
}

export async function proposeFix(
  bug: BugFixInput,
  opts?: {
    provider?: AIProvider;
    repoRoot?: string;
    /**
     * Optional override for fetching the "current" content of a file —
     * used in production to read from the remote GitHub main branch so
     * the diff applies against what the PR will actually compare against.
     * Default: read from local disk.
     */
    readBaseFile?: (p: string) => Promise<string | null>;
  },
): Promise<BugFixProposal> {
  if (!isPriorityAllowed(bug.priority)) {
    throw new BugFixValidationError(
      "PRIORITY_TOO_HIGH",
      `Draft-fix is disabled for priority ${bug.priority ?? "untriaged"}; max allowed is ${maxAllowedPriority()}.`,
    );
  }

  const repoRoot = opts?.repoRoot ?? process.cwd();
  const provider = opts?.provider ?? getAIProvider();
  const readBaseFile =
    opts?.readBaseFile ??
    (async (p: string) => {
      try {
        return await fs.readFile(path.join(repoRoot, p), "utf8");
      } catch {
        return null;
      }
    });

  const contextFiles = await gatherContext(bug, readBaseFile);
  const prompt = buildPrompt(bug, contextFiles);

  const raw = await provider.generateText({
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: prompt },
    ],
    maxTokens: 2500,
    json: true,
  });

  if (!raw) {
    throw new BugFixValidationError("PROVIDER_FAILED", "AI provider returned no response.");
  }

  const parsed = safeParseJSON(raw);
  if (!parsed || typeof parsed !== "object") {
    logger.warn("Bug-fix: AI returned non-JSON", {
      head: raw.slice(0, 250),
      tail: raw.slice(-250),
      length: raw.length,
      parseError: describeParseError(raw),
    });
    throw new BugFixValidationError("PROVIDER_FAILED", "AI response was not valid JSON.");
  }

  const proposal = parsed as { rationale?: unknown; changes?: unknown };
  const rationale = typeof proposal.rationale === "string" ? proposal.rationale : "";
  const changesRaw = Array.isArray(proposal.changes) ? proposal.changes : null;

  if (!changesRaw || changesRaw.length === 0) {
    throw new BugFixValidationError("EMPTY_PROPOSAL", "AI did not propose any file changes.");
  }
  if (changesRaw.length > MAX_FILES_PER_PROPOSAL) {
    throw new BugFixValidationError(
      "TOO_MANY_FILES",
      `Proposal touches ${changesRaw.length} files; cap is ${MAX_FILES_PER_PROPOSAL}.`,
    );
  }

  const changes: BugFixChange[] = [];
  for (const c of changesRaw) {
    const ch = c as { path?: unknown; unifiedDiff?: unknown };
    if (typeof ch.path !== "string" || typeof ch.unifiedDiff !== "string") {
      throw new BugFixValidationError(
        "EMPTY_PROPOSAL",
        "Each change must include `path` and `unifiedDiff`.",
      );
    }
    const filePath = ch.path.trim();
    if (!isPathInsideRepo(repoRoot, filePath)) {
      throw new BugFixValidationError("PATH_OUTSIDE_REPO", `Path "${filePath}" is not inside the repo.`);
    }
    if (isPathDenylisted(filePath)) {
      throw new BugFixValidationError(
        "DENYLISTED_PATH",
        `Path "${filePath}" is protected and cannot be auto-edited.`,
      );
    }

    // Parse + measure the diff up-front.
    let analysis;
    try {
      analysis = analyzeDiff(ch.unifiedDiff);
    } catch (err) {
      logger.warn("Bug-fix: unified diff failed to parse", {
        path: filePath,
        error: err instanceof Error ? err.message : String(err),
        diff: ch.unifiedDiff.slice(0, 1200),
      });
      throw new BugFixValidationError(
        "DIFF_MALFORMED",
        `Could not parse unified diff for "${filePath}": ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    if (analysis.parsed.length === 0 || analysis.hunks === 0) {
      throw new BugFixValidationError(
        "DIFF_MALFORMED",
        `Unified diff for "${filePath}" contains no hunks.`,
      );
    }
    if (analysis.hunks > MAX_HUNKS_PER_FILE) {
      throw new BugFixValidationError(
        "TOO_MANY_HUNKS",
        `Diff for "${filePath}" has ${analysis.hunks} hunks; cap is ${MAX_HUNKS_PER_FILE}.`,
      );
    }
    const total = analysis.added + analysis.removed;
    if (total > MAX_CHANGED_LINES_PER_FILE) {
      throw new BugFixValidationError(
        "DIFF_TOO_LARGE",
        `Diff for "${filePath}" changes ${total} lines (${analysis.added}+, ${analysis.removed}-); cap is ${MAX_CHANGED_LINES_PER_FILE}.`,
      );
    }

    // Apply the SANITIZED diff against the base file.
    // We use a context-search applier rather than strict line-number matching
    // because LLMs routinely hallucinate the @@ line numbers while getting
    // the surrounding context right. See applyByContext() below.
    const originalContent = await readBaseFile(filePath);
    let applied: string | null;
    try {
      applied = applyByContext(originalContent ?? "", analysis.parsed);
    } catch (err) {
      logger.warn("Bug-fix: diff failed to apply", {
        path: filePath,
        reason: err instanceof Error ? err.message : String(err),
        head: analysis.sanitized.slice(0, 600),
      });
      throw new BugFixValidationError(
        "DIFF_APPLY_FAILED",
        `Unified diff for "${filePath}" does not apply cleanly against the current file: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    changes.push({
      path: filePath,
      unifiedDiff: analysis.sanitized,
      originalContent,
      newContent: applied,
      stats: { added: analysis.added, removed: analysis.removed, hunks: analysis.hunks },
    });
  }

  return {
    rationale,
    changes,
    generatedAt: new Date().toISOString(),
  };
}

export function validateProposal(
  proposal: BugFixProposal,
  opts: { bugPriority: BugFixInput["priority"]; repoRoot?: string },
): void {
  const repoRoot = opts.repoRoot ?? process.cwd();
  if (!isPriorityAllowed(opts.bugPriority)) {
    throw new BugFixValidationError("PRIORITY_TOO_HIGH", `Priority ${opts.bugPriority ?? "untriaged"} not allowed.`);
  }
  if (!proposal.changes || proposal.changes.length === 0) {
    throw new BugFixValidationError("EMPTY_PROPOSAL", "Proposal has no changes.");
  }
  if (proposal.changes.length > MAX_FILES_PER_PROPOSAL) {
    throw new BugFixValidationError("TOO_MANY_FILES", `Exceeds ${MAX_FILES_PER_PROPOSAL} files.`);
  }
  for (const c of proposal.changes) {
    if (!isPathInsideRepo(repoRoot, c.path)) {
      throw new BugFixValidationError("PATH_OUTSIDE_REPO", `Path "${c.path}" escapes repo root.`);
    }
    if (isPathDenylisted(c.path)) {
      throw new BugFixValidationError("DENYLISTED_PATH", `Path "${c.path}" is protected.`);
    }
    const total = c.stats.added + c.stats.removed;
    if (total > MAX_CHANGED_LINES_PER_FILE) {
      throw new BugFixValidationError("DIFF_TOO_LARGE", `"${c.path}" changes ${total} lines.`);
    }
    if (c.stats.hunks > MAX_HUNKS_PER_FILE) {
      throw new BugFixValidationError("TOO_MANY_HUNKS", `"${c.path}" has ${c.stats.hunks} hunks.`);
    }
  }
}

/**
 * Apply unified-diff hunks by searching for each hunk's pre-change body in
 * the source, independent of the declared @@ line numbers.
 *
 * For each hunk we extract:
 *   - `oldBlock`: context lines + `-` lines, in order (what should be in source)
 *   - `newBlock`: context lines + `+` lines, in order (what we want instead)
 *
 * We then find oldBlock in the source (must be exactly one match, else we
 * refuse — ambiguous patches are a known footgun). We replace it with
 * newBlock and move on to the next hunk.
 *
 * This is intentionally stricter than `diff.applyPatch`: if context matches
 * in zero or multiple places, we throw rather than silently pick one.
 */
function applyByContext(source: string, parsed: StructuredPatch[]): string {
  let current = source;
  for (const p of parsed) {
    for (const hunk of p.hunks) {
      const { oldBlock, newBlock } = extractHunkBlocks(hunk);
      if (oldBlock.length === 0) {
        // Pure addition (empty old-side). Require a newBlock and append — but
        // without context we can't safely place it. Reject.
        throw new Error("hunk has no old-side context or removals; cannot locate insertion point");
      }
      const oldText = oldBlock.join("\n");
      const newText = newBlock.join("\n");

      // Count non-overlapping occurrences.
      const occurrences = countOccurrences(current, oldText);
      if (occurrences === 0) {
        throw new Error(
          `hunk context not found in source — AI likely based the diff on a different version of the file`,
        );
      }
      if (occurrences > 1) {
        throw new Error(
          `hunk context matches ${occurrences} places in the source — ambiguous; widen the context lines`,
        );
      }
      current = current.replace(oldText, newText);
    }
  }
  return current;
}

function extractHunkBlocks(hunk: StructuredPatchHunk): { oldBlock: string[]; newBlock: string[] } {
  const oldBlock: string[] = [];
  const newBlock: string[] = [];
  for (const line of hunk.lines) {
    if (line.startsWith("\\")) continue; // "\ No newline at end of file"
    const marker = line[0];
    const content = line.slice(1);
    if (marker === "-") {
      oldBlock.push(content);
    } else if (marker === "+") {
      newBlock.push(content);
    } else {
      // Context — appears on both sides.
      oldBlock.push(content);
      newBlock.push(content);
    }
  }
  return { oldBlock, newBlock };
}

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  let count = 0;
  let idx = 0;
  while ((idx = haystack.indexOf(needle, idx)) !== -1) {
    count++;
    idx += needle.length;
  }
  return count;
}

function cleanJSON(text: string): string {
  return text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

function safeParseJSON(text: string): unknown {
  const cleaned = cleanJSON(text);
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function describeParseError(text: string): string {
  const cleaned = cleanJSON(text);
  try {
    JSON.parse(cleaned);
    return "no-error";
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const posMatch = msg.match(/position (\d+)/);
    if (posMatch) {
      const idx = Number(posMatch[1]);
      const context = cleaned.slice(Math.max(0, idx - 40), idx + 40);
      return `${msg} — context: «${context}»`;
    }
    return msg;
  }
}

async function gatherContext(
  bug: BugFixInput,
  readBaseFile: (p: string) => Promise<string | null>,
): Promise<{ path: string; content: string }[]> {
  const candidates: string[] = [];

  const pathRx = /\b((?:src|app|prisma|scripts)\/[\w.\-\/()[\]@]+\.(?:tsx?|jsx?|prisma|css|mjs|json|md))\b/g;
  const text = `${bug.title}\n${bug.description}`;
  for (const m of text.matchAll(pathRx)) {
    const clean = m[1].replace(/[.,;:)\]]+$/, "");
    if (!candidates.includes(clean)) candidates.push(clean);
  }

  if (bug.route) {
    const clean = bug.route.replace(/^\/+|\/+$/g, "");
    for (const c of [`src/app/${clean}/page.tsx`, `src/app/${clean}/route.ts`]) {
      if (!candidates.includes(c)) candidates.push(c);
    }
  }

  const out: { path: string; content: string }[] = [];
  for (const rel of candidates) {
    if (out.length >= 3) break;
    if (isPathDenylisted(rel)) continue;
    const content = await readBaseFile(rel);
    if (content !== null) {
      // Cap per file at 12k chars so the prompt stays under the token budget
      // while leaving room for a reasonably sized file (~360 lines).
      out.push({ path: rel, content: content.slice(0, 12_000) });
    }
  }
  return out;
}

const SYSTEM_PROMPT = `You are a careful senior engineer proposing a minimal, surgical code fix as a UNIFIED DIFF.

Respond with STRICT JSON (no markdown, no prose outside JSON):

{
  "rationale": "One paragraph explaining the bug and why this fix resolves it.",
  "changes": [
    {
      "path": "src/path/to/file.tsx",
      "unifiedDiff": "--- a/src/path/to/file.tsx\\n+++ b/src/path/to/file.tsx\\n@@ -42,7 +42,7 @@\\n <context>\\n-<old line>\\n+<new line>\\n <context>\\n"
    }
  ]
}

Rules you MUST follow:
- Return a UNIFIED DIFF in the "unifiedDiff" field. NOT full file contents.
- Diffs must be valid unified format with --- / +++ headers and @@ hunk headers.
- Include AT LEAST 3 lines of context before and after each changed line. These must match the file EXACTLY — character for character, including whitespace.
- Only change lines that are directly necessary to fix the reported bug. Never "improve", refactor, or reformat unrelated code.
- At most 3 files. At most 8 hunks per file. At most 200 total changed lines per file.
- Do NOT propose changes to: auth code, prisma schema, middleware, .env, migration scripts.
- If the context is insufficient, return {"rationale": "Cannot propose fix with available context: <reason>", "changes": []}.`;

function buildPrompt(bug: BugFixInput, contextFiles: { path: string; content: string }[]): string {
  const lines: string[] = [];
  lines.push("Bug report:");
  lines.push(`  Title: ${bug.title}`);
  lines.push(`  Priority: ${bug.priority ?? "untriaged"}`);
  lines.push(`  Category: ${bug.category ?? "uncategorized"}`);
  lines.push(`  Page URL: ${bug.pageUrl}`);
  lines.push(`  Route: ${bug.route ?? "(unknown)"}`);
  if (bug.aiSummary) lines.push(`  Summary: ${bug.aiSummary}`);
  lines.push("");
  lines.push("  Description:");
  lines.push(bug.description.split("\n").map((l) => `    ${l}`).join("\n"));
  lines.push("");

  if (contextFiles.length > 0) {
    lines.push("Current file contents (this is what the diff will be applied against — copy context lines verbatim):");
    for (const f of contextFiles) {
      lines.push(`\n=== ${f.path} ===`);
      lines.push(f.content);
    }
  } else {
    lines.push(
      "No source files were automatically matched. Propose changes only if you can do so responsibly with the description alone.",
    );
  }

  return lines.join("\n");
}

// ─── PR creation ──────────────────────────────────────────────────────

export interface OpenPrResult {
  prUrl: string;
  branchName: string;
}

export async function openPrFromProposal(
  bug: { id: string; title: string; priority: BugFixInput["priority"] },
  proposal: BugFixProposal,
): Promise<OpenPrResult> {
  validateProposal(proposal, { bugPriority: bug.priority });

  const token = process.env.GITHUB_APP_TOKEN;
  const repo = process.env.GITHUB_REPO;
  if (!token || !repo || !repo.includes("/")) {
    throw new BugFixValidationError(
      "PROVIDER_FAILED",
      "GitHub is not configured (GITHUB_APP_TOKEN / GITHUB_REPO). Configure these to enable auto-PR.",
    );
  }

  let OctokitCtor: new (opts: { auth: string }) => {
    rest: {
      git: {
        getRef: (p: { owner: string; repo: string; ref: string }) => Promise<{ data: { object: { sha: string } } }>;
        createBlob: (p: { owner: string; repo: string; content: string; encoding: string }) => Promise<{ data: { sha: string } }>;
        createTree: (p: { owner: string; repo: string; base_tree: string; tree: Array<{ path: string; mode: "100644"; type: "blob"; sha: string }> }) => Promise<{ data: { sha: string } }>;
        createCommit: (p: { owner: string; repo: string; message: string; tree: string; parents: string[] }) => Promise<{ data: { sha: string } }>;
        createRef: (p: { owner: string; repo: string; ref: string; sha: string }) => Promise<unknown>;
      };
      pulls: {
        create: (p: { owner: string; repo: string; title: string; head: string; base: string; body: string }) => Promise<{ data: { html_url: string } }>;
      };
    };
  };
  try {
    const dynamicImport = new Function("s", "return import(s)") as (s: string) => Promise<unknown>;
    const mod = (await dynamicImport("@octokit/rest")) as { Octokit: typeof OctokitCtor };
    OctokitCtor = mod.Octokit;
  } catch {
    throw new BugFixValidationError(
      "PROVIDER_FAILED",
      "@octokit/rest is not installed. Run `npm install @octokit/rest` to enable PR creation.",
    );
  }

  const [owner, repoName] = repo.split("/");
  const octokit = new OctokitCtor({ auth: token });
  const branchName = `bugs/${bug.id}-${slugify(bug.title).slice(0, 40)}`;
  const baseBranch = process.env.GITHUB_BASE_BRANCH || "main";

  const { data: baseRef } = await octokit.rest.git.getRef({
    owner,
    repo: repoName,
    ref: `heads/${baseBranch}`,
  });
  const baseSha = baseRef.object.sha;

  const treeEntries = await Promise.all(
    proposal.changes.map(async (c) => {
      const { data: blob } = await octokit.rest.git.createBlob({
        owner,
        repo: repoName,
        content: c.newContent,
        encoding: "utf-8",
      });
      return {
        path: c.path,
        mode: "100644" as const,
        type: "blob" as const,
        sha: blob.sha,
      };
    }),
  );

  const { data: tree } = await octokit.rest.git.createTree({
    owner,
    repo: repoName,
    base_tree: baseSha,
    tree: treeEntries,
  });

  const { data: commit } = await octokit.rest.git.createCommit({
    owner,
    repo: repoName,
    message: `fix(bug-${bug.id}): ${bug.title}\n\n${proposal.rationale}`,
    tree: tree.sha,
    parents: [baseSha],
  });

  await octokit.rest.git.createRef({
    owner,
    repo: repoName,
    ref: `refs/heads/${branchName}`,
    sha: commit.sha,
  });

  const { data: pr } = await octokit.rest.pulls.create({
    owner,
    repo: repoName,
    title: `fix(bug-${bug.id}): ${bug.title}`,
    head: branchName,
    base: baseBranch,
    body: [
      `Auto-drafted fix for bug ${bug.id} (priority: ${bug.priority}).`,
      "",
      "## Rationale",
      proposal.rationale,
      "",
      "## Files changed",
      ...proposal.changes.map(
        (c) => `- \`${c.path}\` — ${c.stats.added}+ / ${c.stats.removed}- across ${c.stats.hunks} hunk${c.stats.hunks === 1 ? "" : "s"}`,
      ),
      "",
      "_This PR was generated by MasterAlp's bug-triage autofix. Review carefully before merging._",
    ].join("\n"),
  });

  logger.info("Bug-fix PR opened", { bugId: bug.id, prUrl: pr.html_url, branch: branchName });
  return { prUrl: pr.html_url, branchName };
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
