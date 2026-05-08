/**
 * Backfill embeddings for existing rows.
 *
 * Run: pnpm tsx scripts/backfill-embeddings.ts [--target=MaterialChunk|AgentMemory] [--limit=500] [--dry]
 *
 * Idempotent — only processes rows whose embedding column is null.
 * Batches via embedTextBatch(); persists via raw SQL. Safe to re-run.
 *
 * The script uses the same embeddings service the runtime path uses, so
 * dedup + retrieval start working as soon as backfill catches up.
 */

import { db } from "../src/lib/db";
import {
  EMBEDDING_DIM,
  embedTextBatch,
  persistEmbedding,
} from "../src/lib/services/embeddings";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const targetArg = args.find((a) => a.startsWith("--target="));
const limitArg = args.find((a) => a.startsWith("--limit="));
const target =
  (targetArg?.split("=")[1] as "MaterialChunk" | "AgentMemory" | "all" | undefined) ??
  "all";
const limit = limitArg ? Number(limitArg.split("=")[1]) : 500;
const BATCH = 50;

async function backfillMaterialChunks(maxRows: number): Promise<number> {
  // Find chunks lacking embeddings, oldest first.
  const rows = await db.$queryRawUnsafe<
    Array<{ id: string; text: string }>
  >(
    `SELECT "id", "text" FROM "material_chunks"
     WHERE "embedding" IS NULL AND "text" IS NOT NULL AND length("text") > 0
     ORDER BY "createdAt" ASC
     LIMIT $1`,
    maxRows,
  );
  if (rows.length === 0) return 0;
  console.log(`[backfill] MaterialChunk: ${rows.length} pending`);
  let done = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const slice = rows.slice(i, i + BATCH);
    const vecs = await embedTextBatch(slice.map((r) => r.text));
    for (let k = 0; k < slice.length; k++) {
      const v = vecs[k];
      if (!v || v.length !== EMBEDDING_DIM) continue;
      if (dry) continue;
      await persistEmbedding({
        refType: "MaterialChunk",
        refId: slice[k].id,
        vector: v,
      });
      done++;
    }
    console.log(`[backfill] MaterialChunk progress: ${i + slice.length}/${rows.length}`);
  }
  return done;
}

async function backfillAgentMemory(maxRows: number): Promise<number> {
  const rows = await db.$queryRawUnsafe<
    Array<{ id: string; content: string }>
  >(
    `SELECT "id", "content" FROM "agent_memory"
     WHERE "embedding" IS NULL AND "deletedAt" IS NULL
     ORDER BY "createdAt" ASC
     LIMIT $1`,
    maxRows,
  );
  if (rows.length === 0) return 0;
  console.log(`[backfill] AgentMemory: ${rows.length} pending`);
  let done = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const slice = rows.slice(i, i + BATCH);
    const vecs = await embedTextBatch(slice.map((r) => r.content));
    for (let k = 0; k < slice.length; k++) {
      const v = vecs[k];
      if (!v || v.length !== EMBEDDING_DIM) continue;
      if (dry) continue;
      await persistEmbedding({
        refType: "AgentMemory",
        refId: slice[k].id,
        vector: v,
      });
      done++;
    }
    console.log(`[backfill] AgentMemory progress: ${i + slice.length}/${rows.length}`);
  }
  return done;
}

async function main(): Promise<number> {
  console.log(
    `[backfill] target=${target} limit=${limit}${dry ? " (dry-run)" : ""}`,
  );
  let total = 0;
  if (target === "MaterialChunk" || target === "all") {
    total += await backfillMaterialChunks(limit);
  }
  if (target === "AgentMemory" || target === "all") {
    total += await backfillAgentMemory(limit);
  }
  console.log(`[backfill] DONE — embedded ${total} rows`);
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error("[backfill] fatal", err);
    process.exit(1);
  });
