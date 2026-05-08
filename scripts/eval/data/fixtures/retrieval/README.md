# Retrieval eval fixtures

Phase 12b. Each `*.json` file describes one query against a known set of
materials, with the `goldChunkIds` that should appear in the top-K.

Shape:

```jsonc
{
  "name": "retrieval-cs47-loops-invariant",
  "description": "Loop invariant query against the CS 47 lecture pack.",
  "query": "what is a loop invariant",
  "materialIds": ["mat_cs47_lec_loops_v1"],
  "audience": "student",
  "topK": 10,
  "goldChunkIds": ["chunk_loops_invariant_def_p3", "chunk_loops_invariant_proof_p4"],
  "topicHints": ["loop invariant"]
}
```

## Authoring rules

1. `materialIds` must reference real `materials` rows in the DB the eval
   runs against. Production-derived fixtures sample from real teaching
   materials. Synthetic fixtures live in a dedicated **fixture-course**
   (course slug `eval-retrieval`) that lives in dev / staging only —
   never deploy fixture course materials to a live student-facing course.
2. `goldChunkIds` must reference real `material_chunks.id` rows belonging
   to the materials in `materialIds`. The eval reads them from DB at
   runtime; missing chunks count as eval misses (exit code 1).
3. Keep `topK` in [5, 20]. Real-world callers default to 8–10.
4. The eval skips gracefully when **none** of the materialIds exist in
   the DB (treats the fixture as "not yet seeded" rather than failing).

## Seeding

The fixture-course seeding step is a manual one-time op performed during
PR-2 deployment. Until materials are seeded the optimizer cron runs but
records `evalScore = 0` (n=0 fixtures); the dashboard banner explains.
