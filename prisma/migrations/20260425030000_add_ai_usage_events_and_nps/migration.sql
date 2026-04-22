-- /ops — AI usage + NPS data capture.

ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "pilotLabel" TEXT;
CREATE INDEX IF NOT EXISTS "courses_pilotLabel_idx" ON "courses"("pilotLabel");

CREATE TABLE IF NOT EXISTS "ai_usage_events" (
  "id" TEXT PRIMARY KEY,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "userId" TEXT,
  "universityId" TEXT,
  "courseId" TEXT,
  "feature" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "inputTokens" INTEGER NOT NULL DEFAULT 0,
  "outputTokens" INTEGER NOT NULL DEFAULT 0,
  "totalTokens" INTEGER NOT NULL DEFAULT 0,
  "estimatedCost" DECIMAL(10,6) NOT NULL DEFAULT 0,
  "latencyMs" INTEGER,
  "success" BOOLEAN NOT NULL DEFAULT TRUE,
  "errorMessage" TEXT
);
CREATE INDEX IF NOT EXISTS "ai_usage_events_createdAt_idx" ON "ai_usage_events"("createdAt");
CREATE INDEX IF NOT EXISTS "ai_usage_events_userId_createdAt_idx" ON "ai_usage_events"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "ai_usage_events_courseId_createdAt_idx" ON "ai_usage_events"("courseId", "createdAt");
CREATE INDEX IF NOT EXISTS "ai_usage_events_feature_createdAt_idx" ON "ai_usage_events"("feature", "createdAt");
CREATE INDEX IF NOT EXISTS "ai_usage_events_provider_model_createdAt_idx" ON "ai_usage_events"("provider", "model", "createdAt");
ALTER TABLE "ai_usage_events"
  ADD CONSTRAINT "ai_usage_events_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ai_usage_events"
  ADD CONSTRAINT "ai_usage_events_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "nps_responses" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "universityId" TEXT,
  "courseId" TEXT,
  "score" INTEGER NOT NULL,
  "reasonText" TEXT,
  "source" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "nps_responses_createdAt_idx" ON "nps_responses"("createdAt");
CREATE INDEX IF NOT EXISTS "nps_responses_universityId_createdAt_idx" ON "nps_responses"("universityId", "createdAt");
ALTER TABLE "nps_responses"
  ADD CONSTRAINT "nps_responses_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
