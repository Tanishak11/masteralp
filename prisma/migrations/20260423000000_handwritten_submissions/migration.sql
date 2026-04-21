-- Handwritten-answer bulk submission: single file per attempt
-- (PDF or image) the student uploads instead of typing, for
-- professor manual grading. Per-question photos live in the
-- existing `AttemptResponse.answer` JSON, no schema change
-- needed there.

ALTER TABLE "assessment_attempts"
  ADD COLUMN "bulkSubmissionPath" TEXT,
  ADD COLUMN "bulkSubmissionMimeType" TEXT;
