import fs from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import type { AgentTrainingTrace } from "@/generated/prisma/client";
import type {
  ChatMessageJson,
  DatasetManifest,
  DatasetSplits,
  ToolDefinitionJson,
} from "@/lib/types/atlas-edu";

/**
 * Phase 20 — Atlas-Edu-LM dataset builder.
 *
 * Streams matching `agent_training_traces` rows and emits one JSONL line per
 * row in OpenAI fine-tune format. Critically, the `messages` array is
 * preserved verbatim so the distilled model learns to emit the same
 * tool-call JSON the council emits today.
 *
 * V1 writes the JSONL to `tmp/atlas-edu-datasets/<timestamp>.jsonl`. S3
 * upload is deferred to 20b — at that point the manifest grows an `s3Url`
 * field and the writer becomes pluggable.
 */

export type BuildDatasetArgs = {
  agentIds: string[];
  /// Inclusive lower bound on `capturedAt`. Defaults to "no lower bound".
  from?: Date | null;
  /// Exclusive upper bound on `capturedAt`. Defaults to "now".
  to?: Date | null;
  /// When set, only traces with `verifierScore >= minVerifierScore` are
  /// included. Use 0.5 to filter to "verifier-passed" traces.
  minVerifierScore?: number | null;
  /// Train/val ratios. Default 90/10.
  splits?: DatasetSplits;
  /// Output directory; defaults to `tmp/atlas-edu-datasets`. Pure-function
  /// override exists primarily for the smoke test.
  outDir?: string;
  /// Soft cap on emitted lines. Useful for spot-checking; default 50_000.
  limit?: number;
};

const DEFAULT_SPLITS: DatasetSplits = { train: 0.9, val: 0.1 };

export async function buildTrainingDataset(
  args: BuildDatasetArgs,
): Promise<DatasetManifest> {
  const splits = args.splits ?? DEFAULT_SPLITS;
  const limit = args.limit ?? 50_000;
  const outDir = args.outDir ?? path.join(process.cwd(), "tmp", "atlas-edu-datasets");
  fs.mkdirSync(outDir, { recursive: true });

  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonlPath = path.join(outDir, `${ts}.jsonl`);
  const stream = fs.createWriteStream(jsonlPath, { encoding: "utf8" });

  const where = {
    agentId: { in: args.agentIds },
    ...(args.from ? { capturedAt: { gte: args.from } } : {}),
    ...(args.to ? { capturedAt: { lt: args.to } } : {}),
    ...(args.minVerifierScore !== null && args.minVerifierScore !== undefined
      ? { verifierScore: { gte: args.minVerifierScore } }
      : {}),
  } as const;

  let total = 0;
  let trainCount = 0;
  let valCount = 0;
  const agentBreakdown: Record<string, number> = {};
  let first: Date | null = null;
  let last: Date | null = null;

  // Cursor-based scan keeps memory flat regardless of dataset size.
  const pageSize = 200;
  let cursorId: string | null = null;

  while (total < limit) {
    const page: AgentTrainingTrace[] = await db.agentTrainingTrace.findMany({
      where,
      orderBy: [{ capturedAt: "asc" }, { id: "asc" }],
      take: pageSize,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
    });
    if (page.length === 0) break;

    for (const row of page) {
      if (total >= limit) break;
      stream.write(serializeTraceToJsonl(row));
      stream.write("\n");

      // 90/10 split — deterministic on row id so re-runs produce stable splits.
      const isVal = hashFraction(row.id) < splits.val;
      if (isVal) valCount += 1;
      else trainCount += 1;

      agentBreakdown[row.agentId] = (agentBreakdown[row.agentId] ?? 0) + 1;
      if (!first || row.capturedAt < first) first = row.capturedAt;
      if (!last || row.capturedAt > last) last = row.capturedAt;
      total += 1;
    }

    cursorId = page[page.length - 1].id;
    if (page.length < pageSize) break;
  }

  await new Promise<void>((resolve, reject) => {
    stream.end((err: Error | null | undefined) => (err ? reject(err) : resolve()));
  });

  return {
    totalExamples: total,
    agentBreakdown,
    splits,
    splitCounts: { train: trainCount, val: valCount },
    tracesIncludedRange: {
      from: first ? first.toISOString() : null,
      to: last ? last.toISOString() : null,
    },
    jsonlPath,
  };
}

/**
 * Cheap deterministic hash → [0, 1). Used for stable train/val splits.
 * Not crypto — just FNV-1a.
 */
export function hashFraction(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // Coerce to unsigned, scale to [0, 1).
  return ((h >>> 0) % 1_000_000) / 1_000_000;
}

/**
 * Pure helper — turn an in-memory trace shape into a single JSONL line in
 * OpenAI fine-tune format. Exposed so the dataset-builder smoke can assert
 * the serialization without touching the database.
 */
export type SerializableTrace = {
  messages: unknown;
  toolDefinitions: unknown;
};

export function serializeTraceToJsonl(trace: SerializableTrace): string {
  const messages = trace.messages as unknown as ChatMessageJson[];
  const tools = trace.toolDefinitions as unknown as ToolDefinitionJson[];
  const line: Record<string, unknown> = { messages };
  if (Array.isArray(tools) && tools.length > 0) line.tools = tools;
  return JSON.stringify(line);
}
