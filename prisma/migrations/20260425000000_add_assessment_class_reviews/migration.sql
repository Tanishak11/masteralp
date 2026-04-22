-- Class-review artifacts: AI-generated, class-wide review sessions built
-- from the aggregated results of a completed assessment. Many per
-- assessment so regenerations keep history (UI shows the latest).

-- ── assessment_class_reviews ────────────────────────────────────────────
CREATE TABLE "assessment_class_reviews" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "generatedBy" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'GENERATING',
    "content" JSONB,
    "config" JSONB NOT NULL,
    "statsSnapshot" JSONB NOT NULL,
    "attemptCount" INTEGER NOT NULL,
    "model" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assessment_class_reviews_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "assessment_class_reviews_assessmentId_createdAt_idx"
    ON "assessment_class_reviews"("assessmentId", "createdAt");

ALTER TABLE "assessment_class_reviews"
    ADD CONSTRAINT "assessment_class_reviews_assessmentId_fkey"
    FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assessment_class_reviews"
    ADD CONSTRAINT "assessment_class_reviews_generatedBy_fkey"
    FOREIGN KEY ("generatedBy") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
