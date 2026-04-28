-- Phase 24 — Bootstrap Council + Provenance.
--
-- Purely additive: one new LearningEventType value. No schema-level
-- changes needed for provenance — it lives inside the existing
-- TutorMessage.content JSON column as `provenanceLevel ∈ {1..5}`.

ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'SYLLABUS_PARSE_COMPLETED';

ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'BOOTSTRAP_PROPOSED';
