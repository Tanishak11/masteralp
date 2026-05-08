import fs from "node:fs";
import path from "node:path";
import type { Fixture } from "./types";

// Fixtures live alongside the snapshot scripts so devs have one source of
// truth for "what is this agent currently scored against." The directory
// shape supports two layouts:
//
//   scripts/eval/data/fixtures/<agentId>/<mode>/*.json    (verifier-style)
//   scripts/eval/data/fixtures/<agentId>/*.json           (flat — examiner / strategist seeds)
//
// `mode`, when provided, narrows to one subdirectory.
//
// FIXTURE_ROOT is resolved from process.cwd() so the same path works under
// `pnpm tsx scripts/jobs/nightly-eval.ts` AND when imported by the cron
// route handler (Next builds run from the repo root).

const FIXTURE_ROOT = path.join(process.cwd(), "scripts", "eval", "data", "fixtures");

export function fixtureRoot(agentId: string): string {
  return path.join(FIXTURE_ROOT, agentId);
}

export function loadFixtures(agentId: string, mode?: string): Fixture[] {
  const root = fixtureRoot(agentId);
  if (!fs.existsSync(root)) return [];

  const out: Fixture[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (mode && entry.name !== mode) continue;
      const dir = path.join(root, entry.name);
      for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith(".json")) continue;
        const raw = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as Partial<Fixture>;
        out.push({
          name: raw.name ?? f.replace(/\.json$/, ""),
          description: raw.description,
          mode: raw.mode ?? entry.name,
          input: raw.input,
          expected: raw.expected,
        });
      }
    } else if (entry.isFile() && entry.name.endsWith(".json")) {
      if (mode) continue;
      const raw = JSON.parse(
        fs.readFileSync(path.join(root, entry.name), "utf8"),
      ) as Partial<Fixture>;
      out.push({
        name: raw.name ?? entry.name.replace(/\.json$/, ""),
        description: raw.description,
        mode: raw.mode,
        input: raw.input,
        expected: raw.expected,
      });
    }
  }
  return out;
}
