npm warn Unknown env config "devdir". This will stop working in the next major version of npm.
Loaded Prisma config from prisma.config.ts.

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('UNIVERSITY_ADMIN', 'PROFESSOR', 'TEACHING_ASSISTANT', 'STUDENT');

-- CreateEnum
CREATE TYPE "AssessmentType" AS ENUM ('QUIZ', 'EXAM', 'BENCHMARK');

-- CreateEnum
CREATE TYPE "AssessmentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "QuestionType" AS ENUM ('MULTIPLE_CHOICE', 'MULTIPLE_SELECT', 'TRUE_FALSE', 'SHORT_ANSWER', 'LONG_ANSWER');

-- CreateEnum
CREATE TYPE "DifficultyLevel" AS ENUM ('EASY', 'MEDIUM', 'HARD');

-- CreateEnum
CREATE TYPE "AttemptStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'GRADED', 'REVIEWED');

-- CreateEnum
CREATE TYPE "AttemptType" AS ENUM ('ORIGINAL', 'RETAKE');

-- CreateEnum
CREATE TYPE "RetakeApprovalStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'AUTO_APPROVED');

-- CreateEnum
CREATE TYPE "RemediationStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "RecoveryModel" AS ENUM ('FULL_REPLACE', 'WEIGHTED_AVERAGE', 'PARTIAL_CREDIT', 'BEST_SCORE', 'CAPPED_IMPROVEMENT');

-- CreateEnum
CREATE TYPE "QuestionSourceMode" AS ENUM ('BANK_ONLY', 'AI_ONLY', 'HYBRID');

-- CreateEnum
CREATE TYPE "MaterialType" AS ENUM ('TEXTBOOK', 'SLIDES', 'VIDEO', 'ARTICLE', 'NOTES', 'PRACTICE_SET', 'OTHER');

-- CreateEnum
CREATE TYPE "ConfidenceLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH');

-- CreateEnum
CREATE TYPE "MasteryLevel" AS ENUM ('NOT_STARTED', 'MISCONCEPTION', 'BEGINNING', 'DEVELOPING', 'PROFICIENT', 'MASTERED');

-- CreateEnum
CREATE TYPE "StudyPlanStatus" AS ENUM ('ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MissionType" AS ENUM ('MISCONCEPTION_CORRECTION', 'PRACTICE_DRILL', 'GAP_FILL', 'REVIEW', 'REASSESSMENT', 'TEACHER_ASSIGNED');

-- CreateEnum
CREATE TYPE "MissionStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "MissionItemType" AS ENUM ('READ_EXPLANATION', 'ANSWER_QUESTION', 'REVIEW_MATERIAL', 'CONFIDENCE_CHECK', 'REFLECTION', 'CUSTOM');

-- CreateEnum
CREATE TYPE "LearningEventType" AS ENUM ('ASSESSMENT_STARTED', 'ASSESSMENT_SUBMITTED', 'RESPONSE_ANSWERED', 'CONFIDENCE_SUBMITTED', 'MASTERY_UPDATED', 'STUDY_PLAN_GENERATED', 'MISSION_COMPLETED', 'MISSION_ITEM_COMPLETED', 'STREAK_EXTENDED', 'STREAK_BROKEN', 'REMEDIATION_STARTED', 'REMEDIATION_COMPLETED', 'RETAKE_REQUESTED', 'RETAKE_COMPLETED', 'INTERVENTION_CREATED', 'INTERVENTION_ACKNOWLEDGED', 'INTERVENTION_RESOLVED', 'ONBOARDING_COMPLETED', 'INTEGRATION_CONNECTED', 'INTEGRATION_SYNCED');

-- CreateEnum
CREATE TYPE "InterventionType" AS ENUM ('REVIEW_TOPIC', 'PRACTICE_CONCEPT', 'OFFICE_HOURS', 'GENERAL_MESSAGE', 'NOTE', 'MEETING_REQUEST', 'CUSTOM_MISSION', 'RESOURCE_SHARE', 'ALERT_ACKNOWLEDGMENT');

-- CreateEnum
CREATE TYPE "InterventionStatus" AS ENUM ('ACTIVE', 'ACKNOWLEDGED', 'RESOLVED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "IntegrationType" AS ENUM ('LMS_CANVAS', 'LMS_BLACKBOARD', 'LMS_MOODLE', 'SIS_ROSTER', 'QUESTION_BANK', 'CONTENT_PROVIDER', 'SSO_SAML', 'SSO_OIDC', 'ANALYTICS_EXPORT', 'MCP_SERVER', 'CUSTOM_API');

-- CreateEnum
CREATE TYPE "IntegrationConnectionStatus" AS ENUM ('PENDING', 'CONNECTED', 'ERROR', 'DISABLED');

-- CreateEnum
CREATE TYPE "SyncJobStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "universities" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "domain" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "settings" JSONB,
    "ssoEnabled" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "universities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "universityId" TEXT,
    "avatarUrl" TEXT,
    "onboardedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "courses" (
    "id" TEXT NOT NULL,
    "universityId" TEXT NOT NULL,
    "professorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "term" TEXT NOT NULL,
    "description" TEXT,
    "joinCode" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrollments" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topics" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "concepts" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "concepts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chapters" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "number" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "chapters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_objectives" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "learning_objectives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessments" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" "AssessmentType" NOT NULL,
    "instructions" TEXT,
    "timeLimit" INTEGER,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "totalPoints" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMP(3),
    "closesAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_policies" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "retakesEnabled" BOOLEAN NOT NULL DEFAULT false,
    "retakeLimit" INTEGER NOT NULL DEFAULT 1,
    "retakeWindowDays" INTEGER,
    "remediationRequired" BOOLEAN NOT NULL DEFAULT false,
    "pointsRecoveryEnabled" BOOLEAN NOT NULL DEFAULT false,
    "recoveryModel" "RecoveryModel" NOT NULL DEFAULT 'WEIGHTED_AVERAGE',
    "recoveryCap" DOUBLE PRECISION,
    "retakeEligibilityThreshold" DOUBLE PRECISION,
    "aiQuestionGenEnabled" BOOLEAN NOT NULL DEFAULT false,
    "professorApprovalRequired" BOOLEAN NOT NULL DEFAULT true,
    "questionSourceMode" "QuestionSourceMode" NOT NULL DEFAULT 'BANK_ONLY',
    "sameObjectiveRequired" BOOLEAN NOT NULL DEFAULT true,
    "sameDifficultyRequired" BOOLEAN NOT NULL DEFAULT true,
    "reviewOnly" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "assessment_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_banks" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_banks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_bank_entries" (
    "id" TEXT NOT NULL,
    "questionBankId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,

    CONSTRAINT "question_bank_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "questions" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT,
    "type" "QuestionType" NOT NULL,
    "prompt" TEXT NOT NULL,
    "points" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "difficulty" "DifficultyLevel" NOT NULL DEFAULT 'MEDIUM',
    "explanation" TEXT,
    "answerKey" JSONB,
    "rubric" TEXT,
    "baselineAnswer" TEXT,
    "options" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "retakeEligible" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_topics" (
    "questionId" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,

    CONSTRAINT "question_topics_pkey" PRIMARY KEY ("questionId","topicId")
);

-- CreateTable
CREATE TABLE "question_concepts" (
    "questionId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,

    CONSTRAINT "question_concepts_pkey" PRIMARY KEY ("questionId","conceptId")
);

-- CreateTable
CREATE TABLE "question_chapters" (
    "questionId" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,

    CONSTRAINT "question_chapters_pkey" PRIMARY KEY ("questionId","chapterId")
);

-- CreateTable
CREATE TABLE "question_objectives" (
    "questionId" TEXT NOT NULL,
    "learningObjectiveId" TEXT NOT NULL,

    CONSTRAINT "question_objectives_pkey" PRIMARY KEY ("questionId","learningObjectiveId")
);

-- CreateTable
CREATE TABLE "assessment_attempts" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "attemptType" "AttemptType" NOT NULL DEFAULT 'ORIGINAL',
    "parentAttemptId" TEXT,
    "status" "AttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMP(3),
    "totalScore" DOUBLE PRECISION,
    "maxPossible" DOUBLE PRECISION,
    "percentage" DOUBLE PRECISION,
    "duration" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assessment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attempt_responses" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "answer" JSONB,
    "confidence" "ConfidenceLevel",
    "timeSpent" INTEGER,
    "isCorrect" BOOLEAN,
    "awardedPoints" DOUBLE PRECISION,
    "aiScore" DOUBLE PRECISION,
    "aiScoreConfidence" DOUBLE PRECISION,
    "aiExplanation" TEXT,
    "manualOverride" BOOLEAN NOT NULL DEFAULT false,
    "overridePoints" DOUBLE PRECISION,
    "overrideBy" TEXT,

    CONSTRAINT "attempt_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diagnostic_profiles" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "weakTopics" JSONB NOT NULL,
    "weakConcepts" JSONB NOT NULL,
    "weakObjectives" JSONB NOT NULL,
    "strongAreas" JSONB NOT NULL,
    "signals" JSONB NOT NULL,
    "summary" TEXT,
    "studyPriorityOrder" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diagnostic_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remediation_plans" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "recommendedMaterials" JSONB NOT NULL,
    "aiExplanations" JSONB,
    "practiceQuestions" JSONB,
    "status" "RemediationStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "remediation_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retake_versions" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "sourceAttemptId" TEXT NOT NULL,
    "approvalStatus" "RetakeApprovalStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "generatedQuestions" JSONB NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "retake_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grade_recovery_records" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "originalScore" DOUBLE PRECISION NOT NULL,
    "retakeScore" DOUBLE PRECISION NOT NULL,
    "recoveredPoints" DOUBLE PRECISION NOT NULL,
    "finalScore" DOUBLE PRECISION NOT NULL,
    "recoveryModel" "RecoveryModel" NOT NULL,
    "ruleDetails" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grade_recovery_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "course_materials" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "type" "MaterialType" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "source" TEXT,
    "fileUrl" TEXT,
    "approvedForAi" BOOLEAN NOT NULL DEFAULT false,
    "tags" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "course_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "concept_mastery" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "level" "MasteryLevel" NOT NULL DEFAULT 'NOT_STARTED',
    "hasMisconceptions" BOOLEAN NOT NULL DEFAULT false,
    "isUnstable" BOOLEAN NOT NULL DEFAULT false,
    "responseCount" INTEGER NOT NULL DEFAULT 0,
    "lastAssessedAt" TIMESTAMP(3),
    "history" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "concept_mastery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topic_mastery" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "level" "MasteryLevel" NOT NULL DEFAULT 'NOT_STARTED',
    "hasMisconceptions" BOOLEAN NOT NULL DEFAULT false,
    "isUnstable" BOOLEAN NOT NULL DEFAULT false,
    "responseCount" INTEGER NOT NULL DEFAULT 0,
    "lastAssessedAt" TIMESTAMP(3),
    "history" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "topic_mastery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "study_plans" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "status" "StudyPlanStatus" NOT NULL DEFAULT 'ACTIVE',
    "progressState" TEXT,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "study_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "study_missions" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "conceptId" TEXT,
    "topicId" TEXT,
    "type" "MissionType" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "targetDate" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "MissionStatus" NOT NULL DEFAULT 'PENDING',
    "assignedBy" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "study_missions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "study_mission_items" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "type" "MissionItemType" NOT NULL,
    "title" TEXT NOT NULL,
    "content" JSONB,
    "materialId" TEXT,
    "questionId" TEXT,
    "isCompleted" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "study_mission_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_streaks" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "currentStreak" INTEGER NOT NULL DEFAULT 0,
    "longestStreak" INTEGER NOT NULL DEFAULT 0,
    "lastActivityDate" TIMESTAMP(3),
    "totalMissionsCompleted" INTEGER NOT NULL DEFAULT 0,
    "weeklyMissionsCompleted" INTEGER NOT NULL DEFAULT 0,
    "weekStartDate" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_streaks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interventions" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "type" "InterventionType" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT,
    "status" "InterventionStatus" NOT NULL DEFAULT 'ACTIVE',
    "conceptId" TEXT,
    "topicId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "interventions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_events" (
    "id" TEXT NOT NULL,
    "type" "LearningEventType" NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT,
    "courseId" TEXT,
    "assessmentId" TEXT,
    "conceptId" TEXT,
    "topicId" TEXT,
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "learning_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integrations" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "type" "IntegrationType" NOT NULL,
    "name" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "status" "IntegrationConnectionStatus" NOT NULL DEFAULT 'PENDING',
    "lastSyncAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "integrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_jobs" (
    "id" TEXT NOT NULL,
    "integrationId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" "SyncJobStatus" NOT NULL DEFAULT 'PENDING',
    "result" JSONB,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "generatedBy" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "universities_slug_key" ON "universities"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_universityId_idx" ON "users"("universityId");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE UNIQUE INDEX "courses_joinCode_key" ON "courses"("joinCode");

-- CreateIndex
CREATE INDEX "courses_professorId_idx" ON "courses"("professorId");

-- CreateIndex
CREATE INDEX "courses_universityId_idx" ON "courses"("universityId");

-- CreateIndex
CREATE UNIQUE INDEX "courses_code_term_universityId_key" ON "courses"("code", "term", "universityId");

-- CreateIndex
CREATE INDEX "enrollments_studentId_idx" ON "enrollments"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "enrollments_courseId_studentId_key" ON "enrollments"("courseId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "topics_courseId_name_key" ON "topics"("courseId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "concepts_courseId_name_key" ON "concepts"("courseId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "chapters_courseId_name_key" ON "chapters"("courseId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "learning_objectives_courseId_code_key" ON "learning_objectives"("courseId", "code");

-- CreateIndex
CREATE INDEX "assessments_courseId_idx" ON "assessments"("courseId");

-- CreateIndex
CREATE INDEX "assessments_courseId_status_idx" ON "assessments"("courseId", "status");

-- CreateIndex
CREATE INDEX "assessments_status_idx" ON "assessments"("status");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_policies_assessmentId_key" ON "assessment_policies"("assessmentId");

-- CreateIndex
CREATE UNIQUE INDEX "question_bank_entries_questionBankId_questionId_key" ON "question_bank_entries"("questionBankId", "questionId");

-- CreateIndex
CREATE INDEX "questions_assessmentId_idx" ON "questions"("assessmentId");

-- CreateIndex
CREATE INDEX "questions_type_idx" ON "questions"("type");

-- CreateIndex
CREATE INDEX "assessment_attempts_assessmentId_idx" ON "assessment_attempts"("assessmentId");

-- CreateIndex
CREATE INDEX "assessment_attempts_studentId_idx" ON "assessment_attempts"("studentId");

-- CreateIndex
CREATE INDEX "assessment_attempts_studentId_assessmentId_idx" ON "assessment_attempts"("studentId", "assessmentId");

-- CreateIndex
CREATE INDEX "assessment_attempts_status_idx" ON "assessment_attempts"("status");

-- CreateIndex
CREATE INDEX "assessment_attempts_startedAt_idx" ON "assessment_attempts"("startedAt");

-- CreateIndex
CREATE INDEX "attempt_responses_questionId_idx" ON "attempt_responses"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "attempt_responses_attemptId_questionId_key" ON "attempt_responses"("attemptId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX "diagnostic_profiles_attemptId_key" ON "diagnostic_profiles"("attemptId");

-- CreateIndex
CREATE INDEX "diagnostic_profiles_studentId_idx" ON "diagnostic_profiles"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "remediation_plans_attemptId_key" ON "remediation_plans"("attemptId");

-- CreateIndex
CREATE INDEX "remediation_plans_studentId_idx" ON "remediation_plans"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "retake_versions_sourceAttemptId_key" ON "retake_versions"("sourceAttemptId");

-- CreateIndex
CREATE INDEX "retake_versions_assessmentId_idx" ON "retake_versions"("assessmentId");

-- CreateIndex
CREATE UNIQUE INDEX "grade_recovery_records_attemptId_key" ON "grade_recovery_records"("attemptId");

-- CreateIndex
CREATE INDEX "grade_recovery_records_studentId_idx" ON "grade_recovery_records"("studentId");

-- CreateIndex
CREATE INDEX "course_materials_courseId_idx" ON "course_materials"("courseId");

-- CreateIndex
CREATE INDEX "concept_mastery_studentId_courseId_idx" ON "concept_mastery"("studentId", "courseId");

-- CreateIndex
CREATE INDEX "concept_mastery_courseId_level_idx" ON "concept_mastery"("courseId", "level");

-- CreateIndex
CREATE UNIQUE INDEX "concept_mastery_studentId_conceptId_key" ON "concept_mastery"("studentId", "conceptId");

-- CreateIndex
CREATE INDEX "topic_mastery_studentId_courseId_idx" ON "topic_mastery"("studentId", "courseId");

-- CreateIndex
CREATE INDEX "topic_mastery_courseId_level_idx" ON "topic_mastery"("courseId", "level");

-- CreateIndex
CREATE UNIQUE INDEX "topic_mastery_studentId_topicId_key" ON "topic_mastery"("studentId", "topicId");

-- CreateIndex
CREATE UNIQUE INDEX "study_plans_studentId_courseId_key" ON "study_plans"("studentId", "courseId");

-- CreateIndex
CREATE INDEX "study_missions_planId_targetDate_idx" ON "study_missions"("planId", "targetDate");

-- CreateIndex
CREATE INDEX "study_missions_planId_status_idx" ON "study_missions"("planId", "status");

-- CreateIndex
CREATE INDEX "study_mission_items_missionId_idx" ON "study_mission_items"("missionId");

-- CreateIndex
CREATE UNIQUE INDEX "student_streaks_studentId_courseId_key" ON "student_streaks"("studentId", "courseId");

-- CreateIndex
CREATE INDEX "interventions_studentId_courseId_idx" ON "interventions"("studentId", "courseId");

-- CreateIndex
CREATE INDEX "interventions_studentId_status_idx" ON "interventions"("studentId", "status");

-- CreateIndex
CREATE INDEX "interventions_teacherId_idx" ON "interventions"("teacherId");

-- CreateIndex
CREATE INDEX "interventions_courseId_idx" ON "interventions"("courseId");

-- CreateIndex
CREATE INDEX "learning_events_userId_type_idx" ON "learning_events"("userId", "type");

-- CreateIndex
CREATE INDEX "learning_events_courseId_type_idx" ON "learning_events"("courseId", "type");

-- CreateIndex
CREATE INDEX "learning_events_createdAt_idx" ON "learning_events"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "integrations_orgId_type_key" ON "integrations"("orgId", "type");

-- CreateIndex
CREATE INDEX "sync_jobs_integrationId_idx" ON "sync_jobs"("integrationId");

-- CreateIndex
CREATE INDEX "reports_courseId_idx" ON "reports"("courseId");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_universityId_fkey" FOREIGN KEY ("universityId") REFERENCES "universities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_universityId_fkey" FOREIGN KEY ("universityId") REFERENCES "universities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_professorId_fkey" FOREIGN KEY ("professorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topics" ADD CONSTRAINT "topics_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concepts" ADD CONSTRAINT "concepts_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_objectives" ADD CONSTRAINT "learning_objectives_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_policies" ADD CONSTRAINT "assessment_policies_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_banks" ADD CONSTRAINT "question_banks_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bank_entries" ADD CONSTRAINT "question_bank_entries_questionBankId_fkey" FOREIGN KEY ("questionBankId") REFERENCES "question_banks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bank_entries" ADD CONSTRAINT "question_bank_entries_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_topics" ADD CONSTRAINT "question_topics_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_topics" ADD CONSTRAINT "question_topics_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_concepts" ADD CONSTRAINT "question_concepts_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_concepts" ADD CONSTRAINT "question_concepts_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_chapters" ADD CONSTRAINT "question_chapters_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_chapters" ADD CONSTRAINT "question_chapters_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "chapters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_objectives" ADD CONSTRAINT "question_objectives_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_objectives" ADD CONSTRAINT "question_objectives_learningObjectiveId_fkey" FOREIGN KEY ("learningObjectiveId") REFERENCES "learning_objectives"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_parentAttemptId_fkey" FOREIGN KEY ("parentAttemptId") REFERENCES "assessment_attempts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempt_responses" ADD CONSTRAINT "attempt_responses_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "assessment_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempt_responses" ADD CONSTRAINT "attempt_responses_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnostic_profiles" ADD CONSTRAINT "diagnostic_profiles_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "assessment_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnostic_profiles" ADD CONSTRAINT "diagnostic_profiles_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remediation_plans" ADD CONSTRAINT "remediation_plans_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "assessment_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remediation_plans" ADD CONSTRAINT "remediation_plans_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retake_versions" ADD CONSTRAINT "retake_versions_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retake_versions" ADD CONSTRAINT "retake_versions_sourceAttemptId_fkey" FOREIGN KEY ("sourceAttemptId") REFERENCES "assessment_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retake_versions" ADD CONSTRAINT "retake_versions_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grade_recovery_records" ADD CONSTRAINT "grade_recovery_records_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "assessment_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grade_recovery_records" ADD CONSTRAINT "grade_recovery_records_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_materials" ADD CONSTRAINT "course_materials_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concept_mastery" ADD CONSTRAINT "concept_mastery_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concept_mastery" ADD CONSTRAINT "concept_mastery_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concept_mastery" ADD CONSTRAINT "concept_mastery_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topic_mastery" ADD CONSTRAINT "topic_mastery_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topic_mastery" ADD CONSTRAINT "topic_mastery_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topic_mastery" ADD CONSTRAINT "topic_mastery_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_missions" ADD CONSTRAINT "study_missions_planId_fkey" FOREIGN KEY ("planId") REFERENCES "study_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_mission_items" ADD CONSTRAINT "study_mission_items_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "study_missions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_streaks" ADD CONSTRAINT "student_streaks_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_streaks" ADD CONSTRAINT "student_streaks_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrations" ADD CONSTRAINT "integrations_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "universities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_jobs" ADD CONSTRAINT "sync_jobs_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "integrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

