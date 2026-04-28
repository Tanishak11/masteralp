-- Phase 26 — Self-Verifying Multi-Agent Reasoning.
--
-- Selective Verifier agent re-examines high-stakes outputs (Strategist plans,
-- Examiner questions, Diagnostician inferences) when triggers fire. On second-
-- retry failure the upstream record is persisted with `humanReviewRequired = true`
-- so the Phase-25 professor review queue can surface it.
--
-- Additive only:
--   * strategic_plans.humanReviewRequired       — first-plan or syllabus-change
--                                                  plan that the Verifier flagged
--                                                  twice in a row.
--   * strategic_plans.examHorizonHash           — deterministic hash of the
--                                                  examHorizon used to generate
--                                                  this plan. The Verifier
--                                                  trigger compares it to the
--                                                  current horizon hash to detect
--                                                  syllabus changes.
--   * question_candidates.humanReviewRequired   — borderline-approved Examiner
--                                                  question (Critic confidence
--                                                  0.7..0.85) flagged twice in
--                                                  a row by the Verifier.
--   * LearningEventType.VERIFIER_FLAGGED        — audit trail.

ALTER TABLE "strategic_plans"
  ADD COLUMN "humanReviewRequired" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "examHorizonHash" TEXT;

ALTER TABLE "question_candidates"
  ADD COLUMN "humanReviewRequired" BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'VERIFIER_FLAGGED';
