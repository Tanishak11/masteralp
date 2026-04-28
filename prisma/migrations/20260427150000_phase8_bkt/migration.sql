-- Phase 8 — Bayesian Knowledge Tracing.
--
-- Two new tables:
--   * knowledge_states     — per (student, concept) BKT posterior + params.
--   * cohort_bkt_params    — per (course, concept) EM-fitted population params.
--
-- Strictly additive. Scalar ConceptMastery.score persists for one release
-- as round(pKnown * 100) so the existing UI keeps working unchanged. The
-- LearningEventType 'KNOWLEDGE_STATE_UPDATED' enum value was introduced
-- in 20260427090000_phase1_director_foundation; we just start emitting it.

CREATE TABLE "knowledge_states" (
    "id"             TEXT             NOT NULL,
    "studentId"      TEXT             NOT NULL,
    "conceptId"      TEXT             NOT NULL,
    "courseId"       TEXT             NOT NULL,
    "pKnown"         DOUBLE PRECISION NOT NULL DEFAULT 0.2,
    "pSlip"          DOUBLE PRECISION NOT NULL DEFAULT 0.1,
    "pGuess"         DOUBLE PRECISION NOT NULL DEFAULT 0.25,
    "pTransit"       DOUBLE PRECISION NOT NULL DEFAULT 0.15,
    "variance"       DOUBLE PRECISION NOT NULL DEFAULT 0.16,
    "responseCount"  INTEGER          NOT NULL DEFAULT 0,
    "lastUpdated"    TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "history"        JSONB,
    "createdAt"      TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "knowledge_states_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "knowledge_states_studentId_conceptId_key"
  ON "knowledge_states"("studentId", "conceptId");

CREATE INDEX "knowledge_states_courseId_studentId_idx"
  ON "knowledge_states"("courseId", "studentId");

ALTER TABLE "knowledge_states"
  ADD CONSTRAINT "knowledge_states_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "knowledge_states"
  ADD CONSTRAINT "knowledge_states_conceptId_fkey"
  FOREIGN KEY ("conceptId") REFERENCES "concepts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "knowledge_states"
  ADD CONSTRAINT "knowledge_states_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "courses"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;


CREATE TABLE "cohort_bkt_params" (
    "id"          TEXT             NOT NULL,
    "courseId"    TEXT             NOT NULL,
    "conceptId"   TEXT             NOT NULL,
    "pInit"       DOUBLE PRECISION NOT NULL DEFAULT 0.2,
    "pSlip"       DOUBLE PRECISION NOT NULL DEFAULT 0.1,
    "pGuess"      DOUBLE PRECISION NOT NULL DEFAULT 0.25,
    "pTransit"    DOUBLE PRECISION NOT NULL DEFAULT 0.15,
    "fittedAt"    TIMESTAMP(3),
    "fitN"        INTEGER          NOT NULL DEFAULT 0,
    "createdAt"   TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3)     NOT NULL,

    CONSTRAINT "cohort_bkt_params_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cohort_bkt_params_courseId_conceptId_key"
  ON "cohort_bkt_params"("courseId", "conceptId");

ALTER TABLE "cohort_bkt_params"
  ADD CONSTRAINT "cohort_bkt_params_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "courses"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "cohort_bkt_params"
  ADD CONSTRAINT "cohort_bkt_params_conceptId_fkey"
  FOREIGN KEY ("conceptId") REFERENCES "concepts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
