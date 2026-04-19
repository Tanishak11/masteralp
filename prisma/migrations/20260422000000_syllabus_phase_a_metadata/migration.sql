-- ── Syllabus Phase A — richer metadata capture ──────────────────────────────
-- Phase A rebuilds the syllabus parser to produce 5–10x more signal per call
-- (readings, learning outcomes, prerequisites, textbook chapters, coverage,
-- office hours, grading policy). These columns persist the new fields so the
-- parser's output actually lands in the DB. All additive + nullable — zero
-- downtime, no backfill required, no breaking changes to existing queries.
--
-- Single JSON column per affected table keeps the migration minimal; Phase B
-- will normalize readings / office hours into dedicated tables once the UI
-- demands aggregate queries like "all readings across the term" or
-- "materials organized by required-reading priority".

ALTER TABLE "syllabi"
  ADD COLUMN "metadata" JSONB,
  ADD COLUMN "parseQuality" JSONB,
  ADD COLUMN "enrichmentUsed" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "syllabus_weeks"
  ADD COLUMN "metadata" JSONB;

ALTER TABLE "syllabus_lessons"
  ADD COLUMN "metadata" JSONB;

ALTER TABLE "syllabus_key_dates"
  ADD COLUMN "coverage" JSONB;
