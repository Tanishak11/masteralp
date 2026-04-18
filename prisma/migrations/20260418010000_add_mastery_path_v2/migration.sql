-- Extend SessionPhaseEnum with Mastery Path v2 phases
ALTER TYPE "SessionPhaseEnum" ADD VALUE IF NOT EXISTS 'WARMUP';
ALTER TYPE "SessionPhaseEnum" ADD VALUE IF NOT EXISTS 'TEACH';
ALTER TYPE "SessionPhaseEnum" ADD VALUE IF NOT EXISTS 'GUIDED_PRACTICE';
ALTER TYPE "SessionPhaseEnum" ADD VALUE IF NOT EXISTS 'MIXED_CHALLENGE';
ALTER TYPE "SessionPhaseEnum" ADD VALUE IF NOT EXISTS 'BOSS_CHECK';
ALTER TYPE "SessionPhaseEnum" ADD VALUE IF NOT EXISTS 'REFLECTION';
ALTER TYPE "SessionPhaseEnum" ADD VALUE IF NOT EXISTS 'RESCUE';

-- Extend SessionQuestionPhase with Mastery Path v2 phases
ALTER TYPE "SessionQuestionPhase" ADD VALUE IF NOT EXISTS 'WARMUP';
ALTER TYPE "SessionQuestionPhase" ADD VALUE IF NOT EXISTS 'GUIDED_PRACTICE';
ALTER TYPE "SessionQuestionPhase" ADD VALUE IF NOT EXISTS 'MIXED_CHALLENGE';
ALTER TYPE "SessionQuestionPhase" ADD VALUE IF NOT EXISTS 'BOSS_CHECK';
ALTER TYPE "SessionQuestionPhase" ADD VALUE IF NOT EXISTS 'RESCUE';

-- StudySession: new fields for session version + reflection/rescue state
ALTER TABLE "study_sessions"
  ADD COLUMN IF NOT EXISTS "sessionVersion" INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS "reflectionData" JSONB,
  ADD COLUMN IF NOT EXISTS "rescueContent" JSONB;

-- SessionQuestion: per-question metadata for v2 rendering
ALTER TABLE "session_questions"
  ADD COLUMN IF NOT EXISTS "questionType" TEXT,
  ADD COLUMN IF NOT EXISTS "hint" TEXT,
  ADD COLUMN IF NOT EXISTS "sourceTopicName" TEXT;
