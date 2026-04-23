-- Add per-material flag controlling whether the material is fed to student-side
-- AI retrieval (tutor, micro-lessons, study-plan grounding). Default true so
-- every pre-existing material keeps the behavior it had before this change.
ALTER TABLE "materials"
  ADD COLUMN "studentUse" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX "materials_studentUse_idx" ON "materials"("studentUse");
