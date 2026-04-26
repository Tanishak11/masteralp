-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('UNIVERSITY_ADMIN', 'PROFESSOR', 'TEACHING_ASSISTANT', 'STUDENT', 'MASTERALP_STAFF');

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
CREATE TYPE "ConfidenceLevel" AS ENUM ('VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH');

-- CreateEnum
CREATE TYPE "ErrorType" AS ENUM ('CONCEPTUAL', 'PROCEDURAL', 'COMPUTATIONAL', 'CARELESS', 'TERMINOLOGY', 'PREREQUISITE', 'UNCATEGORISED');

-- CreateEnum
CREATE TYPE "StreakType" AS ENUM ('DAILY_STUDY', 'WEAK_TOPIC_IMPROVEMENT', 'CALIBRATION', 'PRACTICE_COMPLETION', 'RETAKE_PREP');

-- CreateEnum
CREATE TYPE "BadgeCategory" AS ENUM ('CALIBRATION', 'RECOVERY', 'CONSISTENCY', 'MASTERY', 'RETAKE', 'MATERIAL');

-- CreateEnum
CREATE TYPE "MicroLessonType" AS ENUM ('CONCEPT_BREAKDOWN', 'MISTAKE_CORRECTION', 'FORMULA_BOOST', 'ANALOGY_EXPLANATION', 'TEST_REVIEW', 'FAST_REVIEW', 'WRONG_ANSWER_FIX');

-- CreateEnum
CREATE TYPE "TopicMasteryState" AS ENUM ('NOT_STARTED', 'LEARNING', 'UNSTABLE', 'STRONG', 'MASTERED');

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
CREATE TYPE "LearningEventType" AS ENUM ('ASSESSMENT_STARTED', 'ASSESSMENT_SUBMITTED', 'RESPONSE_ANSWERED', 'CONFIDENCE_SUBMITTED', 'MASTERY_UPDATED', 'STUDY_PLAN_GENERATED', 'MISSION_COMPLETED', 'MISSION_ITEM_COMPLETED', 'STREAK_EXTENDED', 'STREAK_BROKEN', 'REMEDIATION_STARTED', 'REMEDIATION_COMPLETED', 'RETAKE_REQUESTED', 'RETAKE_COMPLETED', 'INTERVENTION_CREATED', 'INTERVENTION_ACKNOWLEDGED', 'INTERVENTION_RESOLVED', 'ONBOARDING_COMPLETED', 'INTEGRATION_CONNECTED', 'INTEGRATION_SYNCED', 'XP_EARNED', 'BADGE_UNLOCKED', 'QUEST_COMPLETED', 'BOSS_ROUND_COMPLETED', 'MICRO_LESSON_COMPLETED', 'PRACTICE_SCORED', 'CALIBRATION_UPDATED', 'READINESS_UPDATED', 'SESSION_STARTED', 'SESSION_COMPLETED', 'SESSION_ABANDONED', 'MATERIAL_VIEWED', 'EXPLANATION_VIEWED', 'PROFESSOR_APPROVED', 'PROFESSOR_REJECTED', 'USER_ARCHIVED', 'USER_RESTORED', 'USER_DELETED', 'USER_PURGED', 'USER_STAFF_GRANTED', 'USER_STAFF_REVOKED', 'CLASS_REVIEW_GENERATED');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "SessionPhaseEnum" AS ENUM ('LEARN', 'QUICK_CHECK', 'PRACTICE', 'REPAIR', 'MASTERY_CHECK', 'COMPLETE', 'WARMUP', 'TEACH', 'GUIDED_PRACTICE', 'MIXED_CHALLENGE', 'BOSS_CHECK', 'REFLECTION', 'RESCUE');

-- CreateEnum
CREATE TYPE "SessionQuestionPhase" AS ENUM ('LEARN_CHECK', 'PRACTICE', 'REPAIR', 'MASTERY_CHECK', 'WARMUP', 'GUIDED_PRACTICE', 'MIXED_CHALLENGE', 'BOSS_CHECK', 'RESCUE');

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

-- CreateEnum
CREATE TYPE "EnrollmentStatus" AS ENUM ('APPROVED', 'PENDING_REVIEW', 'DENIED');

-- CreateEnum
CREATE TYPE "FlashcardSource" AS ENUM ('AI_GENERATED', 'PROFESSOR', 'SYSTEM');

-- CreateEnum
CREATE TYPE "GenerationStatus" AS ENUM ('PENDING', 'GENERATING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "MaterialProcessingStatus" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "MaterialAnalysisStatus" AS ENUM ('PENDING', 'ANALYZING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ContentDifficulty" AS ENUM ('INTRODUCTORY', 'INTERMEDIATE', 'ADVANCED', 'MIXED');

-- CreateEnum
CREATE TYPE "RecommendedUse" AS ENUM ('LECTURE_COMPANION', 'PRE_EXAM_REVIEW', 'REMEDIATION', 'DEEP_DIVE', 'QUICK_REFERENCE', 'PRACTICE', 'FOUNDATIONAL', 'SUPPLEMENTARY');

-- CreateEnum
CREATE TYPE "LinkSource" AS ENUM ('EXACT', 'FUZZY', 'AI_INFERRED', 'MANUAL', 'UNLINKED');

-- CreateEnum
CREATE TYPE "SyllabusSourceType" AS ENUM ('UPLOADED_FILE', 'PASTED_TEXT', 'MANUAL');

-- CreateEnum
CREATE TYPE "SyllabusParseStatus" AS ENUM ('PENDING', 'PARSING', 'READY', 'FAILED', 'NEEDS_REVIEW');

-- CreateEnum
CREATE TYPE "SyllabusKeyDateType" AS ENUM ('EXAM', 'MIDTERM', 'FINAL', 'ASSIGNMENT_DUE', 'PROJECT_DUE', 'HOLIDAY', 'BREAK', 'DROP_DEADLINE', 'OTHER');

-- CreateEnum
CREATE TYPE "SyllabusLessonKind" AS ENUM ('LECTURE', 'DISCUSSION', 'LAB', 'RECITATION', 'EXAM', 'HOLIDAY', 'REVIEW', 'OTHER');

-- CreateEnum
CREATE TYPE "BugStatus" AS ENUM ('OPEN', 'TRIAGED', 'IN_PROGRESS', 'PR_DRAFTED', 'RESOLVED', 'WONTFIX', 'DUPLICATE');

-- CreateEnum
CREATE TYPE "BugPriority" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PAID', 'CANCELLED', 'EXEMPT');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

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
    "preferences" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "studentId" TEXT,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "stripeCustomerId" TEXT,
    "stripeSubscriptionId" TEXT,
    "subscriptionStartedAt" TIMESTAMP(3),
    "approvalStatus" "ApprovalStatus" NOT NULL DEFAULT 'APPROVED',
    "approvalActedAt" TIMESTAMP(3),
    "approvalActedBy" TEXT,
    "approvalReason" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" TEXT,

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
    "pilotLabel" TEXT,

    CONSTRAINT "courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrollments" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "EnrollmentStatus" NOT NULL DEFAULT 'APPROVED',

    CONSTRAINT "enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "course_roster_entries" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "addedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "course_roster_entries_pkey" PRIMARY KEY ("id")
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
CREATE TABLE "flashcards" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "conceptId" TEXT,
    "front" TEXT NOT NULL,
    "back" TEXT NOT NULL,
    "source" "FlashcardSource" NOT NULL DEFAULT 'AI_GENERATED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "flashcards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flashcard_reviews" (
    "id" TEXT NOT NULL,
    "flashcardId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "easeFactor" DOUBLE PRECISION NOT NULL DEFAULT 2.5,
    "intervalDays" INTEGER NOT NULL DEFAULT 0,
    "repetitions" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "lastReviewedAt" TIMESTAMP(3),
    "lastGrade" INTEGER,

    CONSTRAINT "flashcard_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "worked_examples" (
    "id" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "problem" TEXT NOT NULL,
    "steps" JSONB NOT NULL,
    "finalAnswer" TEXT,
    "whyItWorks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "worked_examples_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "concept_prerequisites" (
    "id" TEXT NOT NULL,
    "dependentId" TEXT NOT NULL,
    "prerequisiteId" TEXT NOT NULL,
    "strength" DOUBLE PRECISION NOT NULL DEFAULT 0.7,
    "rationale" TEXT,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "concept_prerequisites_pkey" PRIMARY KEY ("id")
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

-- CreateTable
CREATE TABLE "assessment_generation_configs" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "materialIds" JSONB NOT NULL,
    "professorGuidance" JSONB NOT NULL,
    "policyRules" JSONB NOT NULL,
    "generationStatus" "GenerationStatus" NOT NULL DEFAULT 'PENDING',
    "generationResult" JSONB,
    "sourceAttribution" JSONB,
    "coverageAnalysis" JSONB,
    "generationPrompt" TEXT,
    "errorMessage" TEXT,
    "generatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assessment_generation_configs_pkey" PRIMARY KEY ("id")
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
    "sourceMaterialId" TEXT,
    "sourceMaterialChunkId" TEXT,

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
    "bulkSubmissionPath" TEXT,
    "bulkSubmissionMimeType" TEXT,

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
    "errorType" "ErrorType",
    "errorTag" TEXT,
    "errorAnalyzedAt" TIMESTAMP(3),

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
CREATE TABLE "material_folders" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "parentId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_folders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materials" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "folderId" TEXT,
    "courseId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "materialType" "MaterialType" NOT NULL DEFAULT 'OTHER',
    "originalFileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "storagePath" TEXT NOT NULL,
    "extractedText" TEXT,
    "summary" TEXT,
    "topicsCovered" JSONB,
    "processingStatus" "MaterialProcessingStatus" NOT NULL DEFAULT 'PENDING',
    "parsingMetadata" JSONB,
    "pageCount" INTEGER,
    "wordCount" INTEGER,
    "tags" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "analysisStatus" "MaterialAnalysisStatus" NOT NULL DEFAULT 'PENDING',
    "analysisVersion" INTEGER NOT NULL DEFAULT 0,
    "difficulty" "ContentDifficulty",
    "estimatedStudyMins" INTEGER,
    "qualityScore" DOUBLE PRECISION,
    "recommendedUses" JSONB,
    "learningObjectives" JSONB,
    "prerequisiteTopics" JSONB,
    "assessmentRelevance" JSONB,
    "moduleOrUnit" TEXT,
    "chapterRef" TEXT,
    "syllabusLessonId" TEXT,
    "studentUse" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_chunks" (
    "id" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "tokenCount" INTEGER NOT NULL DEFAULT 0,
    "pageNumber" INTEGER,
    "sectionTitle" TEXT,
    "headingPath" TEXT,
    "semanticLabel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_processing_jobs" (
    "id" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "status" "MaterialProcessingStatus" NOT NULL DEFAULT 'PENDING',
    "parserUsed" TEXT,
    "chunksCreated" INTEGER,
    "totalTokens" INTEGER,
    "extractionTime" INTEGER,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_processing_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_relationships" (
    "id" TEXT NOT NULL,
    "fromMaterialId" TEXT NOT NULL,
    "toMaterialId" TEXT NOT NULL,
    "relationType" TEXT NOT NULL,
    "strength" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_relationships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "generated_contents" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "coverageLevel" TEXT,
    "confidenceLevel" TEXT,
    "completenessNotes" TEXT,
    "generationNotes" TEXT,
    "topicBreakdown" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "generated_contents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "generated_content_sources" (
    "id" TEXT NOT NULL,
    "generatedContentId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "chunksUsed" JSONB,
    "relevanceScore" DOUBLE PRECISION,

    CONSTRAINT "generated_content_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_insights" (
    "id" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "shortSummary" TEXT NOT NULL,
    "detailedSummary" TEXT NOT NULL,
    "keyTakeaways" JSONB NOT NULL,
    "topicsJson" JSONB NOT NULL,
    "conceptsJson" JSONB NOT NULL,
    "factsAndFormulas" JSONB,
    "likelyTestablePoints" JSONB NOT NULL,
    "studyPriority" TEXT,
    "difficultyLevel" TEXT NOT NULL,
    "confidenceScore" DOUBLE PRECISION NOT NULL,
    "completenessScore" DOUBLE PRECISION NOT NULL,
    "completenessWarnings" JSONB,
    "contentCategory" TEXT,
    "contentTags" JSONB,
    "learningObjectives" JSONB,
    "recommendedUses" JSONB,
    "prerequisiteTopics" JSONB,
    "assessmentRelevance" JSONB,
    "estimatedStudyMins" INTEGER,
    "moduleDetected" TEXT,
    "chapterDetected" TEXT,
    "keyQuestions" JSONB,
    "modelUsed" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_insights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_topic_entries" (
    "id" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "courseTopicId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "parentTopic" TEXT,
    "importance" TEXT NOT NULL DEFAULT 'MEDIUM',
    "isInferred" BOOLEAN NOT NULL DEFAULT false,
    "sourceChunks" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "linkSource" "LinkSource" NOT NULL DEFAULT 'UNLINKED',
    "linkConfidence" DOUBLE PRECISION,

    CONSTRAINT "material_topic_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_concept_entries" (
    "id" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "courseConceptId" TEXT,
    "name" TEXT NOT NULL,
    "definition" TEXT,
    "category" TEXT,
    "relatedTopics" JSONB,
    "isInferred" BOOLEAN NOT NULL DEFAULT false,
    "sourceChunks" JSONB,
    "linkSource" "LinkSource" NOT NULL DEFAULT 'UNLINKED',
    "linkConfidence" DOUBLE PRECISION,

    CONSTRAINT "material_concept_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_materials" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'source',
    "questionCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assessment_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "study_plan_materials" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'source',
    "missionCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "study_plan_materials_pkey" PRIMARY KEY ("id")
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
    "overview" TEXT,
    "materialContext" JSONB,
    "assessmentContext" JSONB,
    "readinessScore" DOUBLE PRECISION,
    "readinessLevel" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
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
    "explanation" TEXT,
    "sourceAttribution" JSONB,
    "difficulty" TEXT,
    "estimatedMinutes" INTEGER,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "rationale" TEXT,
    "practiceQuestions" JSONB,
    "readinessStatus" TEXT,
    "masteryScore" DOUBLE PRECISION,
    "targetDate" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "MissionStatus" NOT NULL DEFAULT 'PENDING',
    "assignedBy" TEXT,
    "completedAt" TIMESTAMP(3),
    "scheduledAt" TIMESTAMP(3),
    "topicName" TEXT,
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

-- CreateTable
CREATE TABLE "bug_reports" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT,
    "reporterRole" "UserRole",
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "pageUrl" TEXT NOT NULL,
    "userAgent" TEXT,
    "route" TEXT,
    "screenshot" TEXT,
    "status" "BugStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "BugPriority",
    "category" TEXT,
    "aiSummary" TEXT,
    "aiRationale" TEXT,
    "aiProposal" JSONB,
    "aiTriagedAt" TIMESTAMP(3),
    "prUrl" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bug_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "xp_events" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT,
    "amount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "sourceType" TEXT,
    "sourceId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "xp_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_xp" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT,
    "totalXp" INTEGER NOT NULL DEFAULT 0,
    "weeklyXp" INTEGER NOT NULL DEFAULT 0,
    "level" INTEGER NOT NULL DEFAULT 1,
    "weekStartDate" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_xp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "badges" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "BadgeCategory" NOT NULL,
    "iconName" TEXT,
    "threshold" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "badges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_badges" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "badgeId" TEXT NOT NULL,
    "courseId" TEXT,
    "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" JSONB,

    CONSTRAINT "student_badges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "practice_responses" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "missionId" TEXT,
    "questionPrompt" TEXT NOT NULL,
    "questionType" TEXT NOT NULL,
    "difficulty" "DifficultyLevel" NOT NULL DEFAULT 'MEDIUM',
    "answer" JSONB,
    "isCorrect" BOOLEAN NOT NULL,
    "confidence" INTEGER NOT NULL,
    "pointsAwarded" INTEGER NOT NULL,
    "difficultyMultiplier" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "topicName" TEXT,
    "conceptName" TEXT,
    "sourceReference" TEXT,
    "errorType" "ErrorType",
    "errorTag" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "practice_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calibration_scores" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "totalResponses" INTEGER NOT NULL DEFAULT 0,
    "wellCalibratedCount" INTEGER NOT NULL DEFAULT 0,
    "overconfidentCount" INTEGER NOT NULL DEFAULT 0,
    "underconfidentCount" INTEGER NOT NULL DEFAULT 0,
    "calibrationHistory" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calibration_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topic_readiness" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "topicName" TEXT NOT NULL,
    "masteryState" "TopicMasteryState" NOT NULL DEFAULT 'NOT_STARTED',
    "readinessScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "readinessLabel" TEXT NOT NULL DEFAULT 'NOT_READY',
    "practiceAccuracy" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "calibrationScore" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "improvementTrend" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "practiceCount" INTEGER NOT NULL DEFAULT 0,
    "lastPracticedAt" TIMESTAMP(3),
    "history" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "topic_readiness_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "overall_readiness" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "readinessScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "readinessLabel" TEXT NOT NULL DEFAULT 'NOT_READY',
    "practiceAccuracyWeight" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "calibrationWeight" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "weakTopicWeight" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "studyPlanWeight" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "recencyWeight" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "overall_readiness_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gamification_streaks" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT,
    "type" "StreakType" NOT NULL,
    "currentStreak" INTEGER NOT NULL DEFAULT 0,
    "longestStreak" INTEGER NOT NULL DEFAULT 0,
    "lastActivityDate" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gamification_streaks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quest_progress" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "questType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "target" INTEGER NOT NULL DEFAULT 1,
    "current" INTEGER NOT NULL DEFAULT 0,
    "xpReward" INTEGER NOT NULL DEFAULT 0,
    "isCompleted" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quest_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boss_round_attempts" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "assessmentId" TEXT,
    "difficulty" "DifficultyLevel" NOT NULL DEFAULT 'HARD',
    "questions" JSONB NOT NULL,
    "responses" JSONB,
    "totalQuestions" INTEGER NOT NULL,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "totalPoints" INTEGER NOT NULL DEFAULT 0,
    "calibrationScore" DOUBLE PRECISION,
    "passed" BOOLEAN NOT NULL DEFAULT false,
    "readinessBefore" DOUBLE PRECISION,
    "readinessAfter" DOUBLE PRECISION,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "boss_round_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "micro_lessons" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "topicName" TEXT NOT NULL,
    "lessonType" "MicroLessonType" NOT NULL,
    "title" TEXT NOT NULL,
    "hook" TEXT NOT NULL,
    "whyItMatters" TEXT NOT NULL,
    "teachingBeats" JSONB NOT NULL,
    "analogy" TEXT,
    "commonMistake" TEXT,
    "recap" TEXT NOT NULL,
    "conceptCheck" JSONB,
    "sourceReferences" JSONB,
    "difficulty" "DifficultyLevel" NOT NULL DEFAULT 'MEDIUM',
    "generatedFor" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "micro_lessons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "micro_lesson_views" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "reaction" TEXT,
    "clickedAction" TEXT,
    "timeSpentSecs" INTEGER,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "micro_lesson_views_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "study_sessions" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "conceptId" TEXT,
    "topicId" TEXT,
    "topicName" TEXT NOT NULL,
    "missionId" TEXT,
    "status" "SessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "currentPhase" "SessionPhaseEnum" NOT NULL DEFAULT 'LEARN',
    "learnContent" JSONB,
    "masteryBefore" DOUBLE PRECISION,
    "masteryAfter" DOUBLE PRECISION,
    "currentDifficulty" TEXT NOT NULL DEFAULT 'EASY',
    "consecutiveCorrect" INTEGER NOT NULL DEFAULT 0,
    "consecutiveWrong" INTEGER NOT NULL DEFAULT 0,
    "repairCount" INTEGER NOT NULL DEFAULT 0,
    "masteryAttempts" INTEGER NOT NULL DEFAULT 0,
    "sessionVersion" INTEGER NOT NULL DEFAULT 2,
    "reflectionData" JSONB,
    "rescueContent" JSONB,
    "result" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "study_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_questions" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "phase" "SessionQuestionPhase" NOT NULL,
    "questionText" TEXT NOT NULL,
    "options" JSONB,
    "correctAnswer" TEXT NOT NULL,
    "correctIndex" INTEGER,
    "explanation" TEXT,
    "difficulty" TEXT NOT NULL DEFAULT 'MEDIUM',
    "studentAnswer" TEXT,
    "selectedIndex" INTEGER,
    "isCorrect" BOOLEAN,
    "score" DOUBLE PRECISION,
    "confidenceBefore" INTEGER,
    "confidenceAfter" INTEGER,
    "timeToAnswerMs" INTEGER,
    "repairTriggered" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "questionType" TEXT,
    "hint" TEXT,
    "sourceTopicName" TEXT,
    "answeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "session_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "syllabi" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "termStartDate" TIMESTAMP(3) NOT NULL,
    "termEndDate" TIMESTAMP(3) NOT NULL,
    "weekStartsOn" INTEGER NOT NULL DEFAULT 1,
    "timeZone" TEXT NOT NULL DEFAULT 'America/Los_Angeles',
    "sourceType" "SyllabusSourceType" NOT NULL,
    "sourceMaterialId" TEXT,
    "sourceRawText" TEXT,
    "parseStatus" "SyllabusParseStatus" NOT NULL DEFAULT 'PENDING',
    "parseError" TEXT,
    "parseVersion" INTEGER NOT NULL DEFAULT 0,
    "parseModel" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "gradeBreakdown" JSONB,
    "metadata" JSONB,
    "parseQuality" JSONB,
    "enrichmentUsed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "syllabi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "syllabus_weeks" (
    "id" TEXT NOT NULL,
    "syllabusId" TEXT NOT NULL,
    "weekNumber" INTEGER NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "title" TEXT,
    "theme" TEXT,
    "isBreak" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "notesMd" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "syllabus_weeks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "syllabus_lessons" (
    "id" TEXT NOT NULL,
    "syllabusId" TEXT NOT NULL,
    "weekId" TEXT NOT NULL,
    "lessonNumber" INTEGER NOT NULL,
    "globalLessonNumber" INTEGER,
    "kind" "SyllabusLessonKind" NOT NULL DEFAULT 'LECTURE',
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "durationMinutes" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "notesMd" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "syllabus_lessons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "syllabus_lesson_topics" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "topicId" TEXT,
    "extractedName" TEXT NOT NULL,
    "linkSource" "LinkSource" NOT NULL DEFAULT 'UNLINKED',
    "linkConfidence" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "syllabus_lesson_topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "syllabus_lesson_concepts" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "conceptId" TEXT,
    "extractedName" TEXT NOT NULL,
    "linkSource" "LinkSource" NOT NULL DEFAULT 'UNLINKED',
    "linkConfidence" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "syllabus_lesson_concepts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "syllabus_lesson_objectives" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "objectiveId" TEXT,
    "extractedName" TEXT NOT NULL,
    "linkSource" "LinkSource" NOT NULL DEFAULT 'UNLINKED',
    "linkConfidence" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "syllabus_lesson_objectives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "syllabus_key_dates" (
    "id" TEXT NOT NULL,
    "syllabusId" TEXT NOT NULL,
    "weekId" TEXT,
    "type" "SyllabusKeyDateType" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "date" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "assessmentId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "gradeWeight" DOUBLE PRECISION,
    "weightDisplay" TEXT,
    "specText" TEXT,
    "rubricCriteria" JSONB,
    "skillsRequired" JSONB,
    "partnerMode" TEXT,
    "estimatedHours" INTEGER,
    "isGraded" BOOLEAN NOT NULL DEFAULT false,
    "coverage" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "syllabus_key_dates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "syllabus_key_date_topics" (
    "id" TEXT NOT NULL,
    "keyDateId" TEXT NOT NULL,
    "topicId" TEXT,
    "extractedName" TEXT NOT NULL,
    "linkSource" "LinkSource" NOT NULL DEFAULT 'UNLINKED',
    "linkConfidence" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "syllabus_key_date_topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "syllabus_key_date_concepts" (
    "id" TEXT NOT NULL,
    "keyDateId" TEXT NOT NULL,
    "conceptId" TEXT,
    "extractedName" TEXT NOT NULL,
    "linkSource" "LinkSource" NOT NULL DEFAULT 'UNLINKED',
    "linkConfidence" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "syllabus_key_date_concepts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_events" (
    "id" TEXT NOT NULL,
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
    "success" BOOLEAN NOT NULL DEFAULT true,
    "errorMessage" TEXT,

    CONSTRAINT "ai_usage_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nps_responses" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "universityId" TEXT,
    "courseId" TEXT,
    "score" INTEGER NOT NULL,
    "reasonText" TEXT,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nps_responses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "universities_slug_key" ON "universities"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_stripeCustomerId_key" ON "users"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "users_stripeSubscriptionId_key" ON "users"("stripeSubscriptionId");

-- CreateIndex
CREATE INDEX "users_universityId_idx" ON "users"("universityId");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE INDEX "users_approvalStatus_role_idx" ON "users"("approvalStatus", "role");

-- CreateIndex
CREATE INDEX "users_studentId_idx" ON "users"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "courses_joinCode_key" ON "courses"("joinCode");

-- CreateIndex
CREATE INDEX "courses_professorId_idx" ON "courses"("professorId");

-- CreateIndex
CREATE INDEX "courses_universityId_idx" ON "courses"("universityId");

-- CreateIndex
CREATE INDEX "courses_pilotLabel_idx" ON "courses"("pilotLabel");

-- CreateIndex
CREATE UNIQUE INDEX "courses_code_term_universityId_key" ON "courses"("code", "term", "universityId");

-- CreateIndex
CREATE INDEX "enrollments_studentId_idx" ON "enrollments"("studentId");

-- CreateIndex
CREATE INDEX "enrollments_courseId_status_idx" ON "enrollments"("courseId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "enrollments_courseId_studentId_key" ON "enrollments"("courseId", "studentId");

-- CreateIndex
CREATE INDEX "course_roster_entries_courseId_idx" ON "course_roster_entries"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "course_roster_entries_courseId_studentId_key" ON "course_roster_entries"("courseId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "topics_courseId_name_key" ON "topics"("courseId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "concepts_courseId_name_key" ON "concepts"("courseId", "name");

-- CreateIndex
CREATE INDEX "flashcards_courseId_idx" ON "flashcards"("courseId");

-- CreateIndex
CREATE INDEX "flashcards_conceptId_idx" ON "flashcards"("conceptId");

-- CreateIndex
CREATE INDEX "flashcard_reviews_studentId_dueAt_idx" ON "flashcard_reviews"("studentId", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "flashcard_reviews_flashcardId_studentId_key" ON "flashcard_reviews"("flashcardId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "worked_examples_conceptId_studentId_key" ON "worked_examples"("conceptId", "studentId");

-- CreateIndex
CREATE INDEX "concept_prerequisites_prerequisiteId_idx" ON "concept_prerequisites"("prerequisiteId");

-- CreateIndex
CREATE UNIQUE INDEX "concept_prerequisites_dependentId_prerequisiteId_key" ON "concept_prerequisites"("dependentId", "prerequisiteId");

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
CREATE INDEX "assessment_class_reviews_assessmentId_createdAt_idx" ON "assessment_class_reviews"("assessmentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_generation_configs_assessmentId_key" ON "assessment_generation_configs"("assessmentId");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_policies_assessmentId_key" ON "assessment_policies"("assessmentId");

-- CreateIndex
CREATE UNIQUE INDEX "question_bank_entries_questionBankId_questionId_key" ON "question_bank_entries"("questionBankId", "questionId");

-- CreateIndex
CREATE INDEX "questions_assessmentId_idx" ON "questions"("assessmentId");

-- CreateIndex
CREATE INDEX "questions_type_idx" ON "questions"("type");

-- CreateIndex
CREATE INDEX "questions_sourceMaterialId_idx" ON "questions"("sourceMaterialId");

-- CreateIndex
CREATE INDEX "questions_sourceMaterialChunkId_idx" ON "questions"("sourceMaterialChunkId");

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
CREATE INDEX "attempt_responses_errorType_idx" ON "attempt_responses"("errorType");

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
CREATE INDEX "material_folders_userId_idx" ON "material_folders"("userId");

-- CreateIndex
CREATE INDEX "material_folders_courseId_idx" ON "material_folders"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "material_folders_userId_name_parentId_key" ON "material_folders"("userId", "name", "parentId");

-- CreateIndex
CREATE INDEX "materials_userId_idx" ON "materials"("userId");

-- CreateIndex
CREATE INDEX "materials_userId_processingStatus_idx" ON "materials"("userId", "processingStatus");

-- CreateIndex
CREATE INDEX "materials_folderId_idx" ON "materials"("folderId");

-- CreateIndex
CREATE INDEX "materials_courseId_idx" ON "materials"("courseId");

-- CreateIndex
CREATE INDEX "materials_difficulty_idx" ON "materials"("difficulty");

-- CreateIndex
CREATE INDEX "materials_materialType_idx" ON "materials"("materialType");

-- CreateIndex
CREATE INDEX "materials_moduleOrUnit_idx" ON "materials"("moduleOrUnit");

-- CreateIndex
CREATE INDEX "materials_syllabusLessonId_idx" ON "materials"("syllabusLessonId");

-- CreateIndex
CREATE INDEX "materials_studentUse_idx" ON "materials"("studentUse");

-- CreateIndex
CREATE INDEX "material_chunks_materialId_idx" ON "material_chunks"("materialId");

-- CreateIndex
CREATE UNIQUE INDEX "material_chunks_materialId_chunkIndex_key" ON "material_chunks"("materialId", "chunkIndex");

-- CreateIndex
CREATE INDEX "material_processing_jobs_materialId_idx" ON "material_processing_jobs"("materialId");

-- CreateIndex
CREATE INDEX "material_relationships_fromMaterialId_idx" ON "material_relationships"("fromMaterialId");

-- CreateIndex
CREATE INDEX "material_relationships_toMaterialId_idx" ON "material_relationships"("toMaterialId");

-- CreateIndex
CREATE UNIQUE INDEX "material_relationships_fromMaterialId_toMaterialId_relation_key" ON "material_relationships"("fromMaterialId", "toMaterialId", "relationType");

-- CreateIndex
CREATE INDEX "generated_contents_userId_idx" ON "generated_contents"("userId");

-- CreateIndex
CREATE INDEX "generated_contents_userId_type_idx" ON "generated_contents"("userId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "generated_content_sources_generatedContentId_materialId_key" ON "generated_content_sources"("generatedContentId", "materialId");

-- CreateIndex
CREATE UNIQUE INDEX "material_insights_materialId_key" ON "material_insights"("materialId");

-- CreateIndex
CREATE INDEX "material_topic_entries_materialId_idx" ON "material_topic_entries"("materialId");

-- CreateIndex
CREATE INDEX "material_topic_entries_courseTopicId_idx" ON "material_topic_entries"("courseTopicId");

-- CreateIndex
CREATE INDEX "material_topic_entries_name_idx" ON "material_topic_entries"("name");

-- CreateIndex
CREATE INDEX "material_topic_entries_linkSource_idx" ON "material_topic_entries"("linkSource");

-- CreateIndex
CREATE UNIQUE INDEX "material_topic_entries_materialId_name_key" ON "material_topic_entries"("materialId", "name");

-- CreateIndex
CREATE INDEX "material_concept_entries_materialId_idx" ON "material_concept_entries"("materialId");

-- CreateIndex
CREATE INDEX "material_concept_entries_courseConceptId_idx" ON "material_concept_entries"("courseConceptId");

-- CreateIndex
CREATE INDEX "material_concept_entries_name_idx" ON "material_concept_entries"("name");

-- CreateIndex
CREATE INDEX "material_concept_entries_linkSource_idx" ON "material_concept_entries"("linkSource");

-- CreateIndex
CREATE UNIQUE INDEX "material_concept_entries_materialId_name_key" ON "material_concept_entries"("materialId", "name");

-- CreateIndex
CREATE INDEX "assessment_materials_materialId_idx" ON "assessment_materials"("materialId");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_materials_assessmentId_materialId_key" ON "assessment_materials"("assessmentId", "materialId");

-- CreateIndex
CREATE INDEX "study_plan_materials_materialId_idx" ON "study_plan_materials"("materialId");

-- CreateIndex
CREATE UNIQUE INDEX "study_plan_materials_planId_materialId_key" ON "study_plan_materials"("planId", "materialId");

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
CREATE INDEX "study_missions_planId_scheduledAt_idx" ON "study_missions"("planId", "scheduledAt");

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

-- CreateIndex
CREATE INDEX "bug_reports_status_priority_idx" ON "bug_reports"("status", "priority");

-- CreateIndex
CREATE INDEX "bug_reports_reporterId_idx" ON "bug_reports"("reporterId");

-- CreateIndex
CREATE INDEX "xp_events_studentId_createdAt_idx" ON "xp_events"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "xp_events_studentId_courseId_idx" ON "xp_events"("studentId", "courseId");

-- CreateIndex
CREATE UNIQUE INDEX "student_xp_studentId_courseId_key" ON "student_xp"("studentId", "courseId");

-- CreateIndex
CREATE UNIQUE INDEX "badges_slug_key" ON "badges"("slug");

-- CreateIndex
CREATE INDEX "student_badges_studentId_idx" ON "student_badges"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "student_badges_studentId_badgeId_courseId_key" ON "student_badges"("studentId", "badgeId", "courseId");

-- CreateIndex
CREATE INDEX "practice_responses_studentId_courseId_idx" ON "practice_responses"("studentId", "courseId");

-- CreateIndex
CREATE INDEX "practice_responses_studentId_createdAt_idx" ON "practice_responses"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "practice_responses_courseId_topicName_idx" ON "practice_responses"("courseId", "topicName");

-- CreateIndex
CREATE INDEX "practice_responses_studentId_errorType_idx" ON "practice_responses"("studentId", "errorType");

-- CreateIndex
CREATE INDEX "calibration_scores_courseId_idx" ON "calibration_scores"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "calibration_scores_studentId_courseId_key" ON "calibration_scores"("studentId", "courseId");

-- CreateIndex
CREATE INDEX "topic_readiness_studentId_courseId_idx" ON "topic_readiness"("studentId", "courseId");

-- CreateIndex
CREATE UNIQUE INDEX "topic_readiness_studentId_courseId_topicName_key" ON "topic_readiness"("studentId", "courseId", "topicName");

-- CreateIndex
CREATE UNIQUE INDEX "overall_readiness_studentId_courseId_key" ON "overall_readiness"("studentId", "courseId");

-- CreateIndex
CREATE INDEX "gamification_streaks_studentId_idx" ON "gamification_streaks"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "gamification_streaks_studentId_courseId_type_key" ON "gamification_streaks"("studentId", "courseId", "type");

-- CreateIndex
CREATE INDEX "quest_progress_studentId_courseId_idx" ON "quest_progress"("studentId", "courseId");

-- CreateIndex
CREATE INDEX "quest_progress_studentId_isCompleted_idx" ON "quest_progress"("studentId", "isCompleted");

-- CreateIndex
CREATE INDEX "boss_round_attempts_studentId_courseId_idx" ON "boss_round_attempts"("studentId", "courseId");

-- CreateIndex
CREATE INDEX "micro_lessons_courseId_topicName_idx" ON "micro_lessons"("courseId", "topicName");

-- CreateIndex
CREATE INDEX "micro_lessons_generatedFor_idx" ON "micro_lessons"("generatedFor");

-- CreateIndex
CREATE INDEX "micro_lesson_views_studentId_idx" ON "micro_lesson_views"("studentId");

-- CreateIndex
CREATE INDEX "micro_lesson_views_lessonId_idx" ON "micro_lesson_views"("lessonId");

-- CreateIndex
CREATE INDEX "study_sessions_studentId_status_idx" ON "study_sessions"("studentId", "status");

-- CreateIndex
CREATE INDEX "study_sessions_studentId_courseId_idx" ON "study_sessions"("studentId", "courseId");

-- CreateIndex
CREATE INDEX "study_sessions_missionId_idx" ON "study_sessions"("missionId");

-- CreateIndex
CREATE INDEX "session_questions_sessionId_phase_idx" ON "session_questions"("sessionId", "phase");

-- CreateIndex
CREATE INDEX "session_questions_sessionId_sortOrder_idx" ON "session_questions"("sessionId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "syllabi_courseId_key" ON "syllabi"("courseId");

-- CreateIndex
CREATE INDEX "syllabi_parseStatus_idx" ON "syllabi"("parseStatus");

-- CreateIndex
CREATE INDEX "syllabus_weeks_syllabusId_startDate_idx" ON "syllabus_weeks"("syllabusId", "startDate");

-- CreateIndex
CREATE UNIQUE INDEX "syllabus_weeks_syllabusId_weekNumber_key" ON "syllabus_weeks"("syllabusId", "weekNumber");

-- CreateIndex
CREATE INDEX "syllabus_lessons_syllabusId_scheduledAt_idx" ON "syllabus_lessons"("syllabusId", "scheduledAt");

-- CreateIndex
CREATE UNIQUE INDEX "syllabus_lessons_weekId_lessonNumber_key" ON "syllabus_lessons"("weekId", "lessonNumber");

-- CreateIndex
CREATE INDEX "syllabus_lesson_topics_topicId_idx" ON "syllabus_lesson_topics"("topicId");

-- CreateIndex
CREATE INDEX "syllabus_lesson_topics_linkSource_idx" ON "syllabus_lesson_topics"("linkSource");

-- CreateIndex
CREATE UNIQUE INDEX "syllabus_lesson_topics_lessonId_extractedName_key" ON "syllabus_lesson_topics"("lessonId", "extractedName");

-- CreateIndex
CREATE INDEX "syllabus_lesson_concepts_conceptId_idx" ON "syllabus_lesson_concepts"("conceptId");

-- CreateIndex
CREATE INDEX "syllabus_lesson_concepts_linkSource_idx" ON "syllabus_lesson_concepts"("linkSource");

-- CreateIndex
CREATE UNIQUE INDEX "syllabus_lesson_concepts_lessonId_extractedName_key" ON "syllabus_lesson_concepts"("lessonId", "extractedName");

-- CreateIndex
CREATE INDEX "syllabus_lesson_objectives_objectiveId_idx" ON "syllabus_lesson_objectives"("objectiveId");

-- CreateIndex
CREATE INDEX "syllabus_lesson_objectives_linkSource_idx" ON "syllabus_lesson_objectives"("linkSource");

-- CreateIndex
CREATE UNIQUE INDEX "syllabus_lesson_objectives_lessonId_extractedName_key" ON "syllabus_lesson_objectives"("lessonId", "extractedName");

-- CreateIndex
CREATE INDEX "syllabus_key_dates_syllabusId_date_idx" ON "syllabus_key_dates"("syllabusId", "date");

-- CreateIndex
CREATE INDEX "syllabus_key_dates_assessmentId_idx" ON "syllabus_key_dates"("assessmentId");

-- CreateIndex
CREATE INDEX "syllabus_key_dates_syllabusId_isGraded_date_idx" ON "syllabus_key_dates"("syllabusId", "isGraded", "date");

-- CreateIndex
CREATE INDEX "syllabus_key_date_topics_topicId_idx" ON "syllabus_key_date_topics"("topicId");

-- CreateIndex
CREATE INDEX "syllabus_key_date_topics_linkSource_idx" ON "syllabus_key_date_topics"("linkSource");

-- CreateIndex
CREATE UNIQUE INDEX "syllabus_key_date_topics_keyDateId_extractedName_key" ON "syllabus_key_date_topics"("keyDateId", "extractedName");

-- CreateIndex
CREATE INDEX "syllabus_key_date_concepts_conceptId_idx" ON "syllabus_key_date_concepts"("conceptId");

-- CreateIndex
CREATE INDEX "syllabus_key_date_concepts_linkSource_idx" ON "syllabus_key_date_concepts"("linkSource");

-- CreateIndex
CREATE UNIQUE INDEX "syllabus_key_date_concepts_keyDateId_extractedName_key" ON "syllabus_key_date_concepts"("keyDateId", "extractedName");

-- CreateIndex
CREATE INDEX "ai_usage_events_createdAt_idx" ON "ai_usage_events"("createdAt");

-- CreateIndex
CREATE INDEX "ai_usage_events_userId_createdAt_idx" ON "ai_usage_events"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_usage_events_courseId_createdAt_idx" ON "ai_usage_events"("courseId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_usage_events_feature_createdAt_idx" ON "ai_usage_events"("feature", "createdAt");

-- CreateIndex
CREATE INDEX "ai_usage_events_provider_model_createdAt_idx" ON "ai_usage_events"("provider", "model", "createdAt");

-- CreateIndex
CREATE INDEX "nps_responses_createdAt_idx" ON "nps_responses"("createdAt");

-- CreateIndex
CREATE INDEX "nps_responses_universityId_createdAt_idx" ON "nps_responses"("universityId", "createdAt");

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
ALTER TABLE "course_roster_entries" ADD CONSTRAINT "course_roster_entries_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_roster_entries" ADD CONSTRAINT "course_roster_entries_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topics" ADD CONSTRAINT "topics_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concepts" ADD CONSTRAINT "concepts_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcard_reviews" ADD CONSTRAINT "flashcard_reviews_flashcardId_fkey" FOREIGN KEY ("flashcardId") REFERENCES "flashcards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcard_reviews" ADD CONSTRAINT "flashcard_reviews_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "worked_examples" ADD CONSTRAINT "worked_examples_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "worked_examples" ADD CONSTRAINT "worked_examples_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concept_prerequisites" ADD CONSTRAINT "concept_prerequisites_dependentId_fkey" FOREIGN KEY ("dependentId") REFERENCES "concepts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concept_prerequisites" ADD CONSTRAINT "concept_prerequisites_prerequisiteId_fkey" FOREIGN KEY ("prerequisiteId") REFERENCES "concepts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_objectives" ADD CONSTRAINT "learning_objectives_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_class_reviews" ADD CONSTRAINT "assessment_class_reviews_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_class_reviews" ADD CONSTRAINT "assessment_class_reviews_generatedBy_fkey" FOREIGN KEY ("generatedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_generation_configs" ADD CONSTRAINT "assessment_generation_configs_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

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
ALTER TABLE "questions" ADD CONSTRAINT "questions_sourceMaterialId_fkey" FOREIGN KEY ("sourceMaterialId") REFERENCES "materials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_sourceMaterialChunkId_fkey" FOREIGN KEY ("sourceMaterialChunkId") REFERENCES "material_chunks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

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
ALTER TABLE "material_folders" ADD CONSTRAINT "material_folders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_folders" ADD CONSTRAINT "material_folders_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "material_folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materials" ADD CONSTRAINT "materials_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materials" ADD CONSTRAINT "materials_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "material_folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materials" ADD CONSTRAINT "materials_syllabusLessonId_fkey" FOREIGN KEY ("syllabusLessonId") REFERENCES "syllabus_lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_chunks" ADD CONSTRAINT "material_chunks_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_processing_jobs" ADD CONSTRAINT "material_processing_jobs_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_relationships" ADD CONSTRAINT "material_relationships_fromMaterialId_fkey" FOREIGN KEY ("fromMaterialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_relationships" ADD CONSTRAINT "material_relationships_toMaterialId_fkey" FOREIGN KEY ("toMaterialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_contents" ADD CONSTRAINT "generated_contents_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_content_sources" ADD CONSTRAINT "generated_content_sources_generatedContentId_fkey" FOREIGN KEY ("generatedContentId") REFERENCES "generated_contents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_content_sources" ADD CONSTRAINT "generated_content_sources_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_insights" ADD CONSTRAINT "material_insights_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_topic_entries" ADD CONSTRAINT "material_topic_entries_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_concept_entries" ADD CONSTRAINT "material_concept_entries_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_materials" ADD CONSTRAINT "assessment_materials_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_materials" ADD CONSTRAINT "assessment_materials_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_plan_materials" ADD CONSTRAINT "study_plan_materials_planId_fkey" FOREIGN KEY ("planId") REFERENCES "study_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_plan_materials" ADD CONSTRAINT "study_plan_materials_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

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

-- AddForeignKey
ALTER TABLE "bug_reports" ADD CONSTRAINT "bug_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "xp_events" ADD CONSTRAINT "xp_events_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_xp" ADD CONSTRAINT "student_xp_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_badges" ADD CONSTRAINT "student_badges_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_badges" ADD CONSTRAINT "student_badges_badgeId_fkey" FOREIGN KEY ("badgeId") REFERENCES "badges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_responses" ADD CONSTRAINT "practice_responses_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calibration_scores" ADD CONSTRAINT "calibration_scores_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topic_readiness" ADD CONSTRAINT "topic_readiness_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "overall_readiness" ADD CONSTRAINT "overall_readiness_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gamification_streaks" ADD CONSTRAINT "gamification_streaks_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quest_progress" ADD CONSTRAINT "quest_progress_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boss_round_attempts" ADD CONSTRAINT "boss_round_attempts_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "micro_lesson_views" ADD CONSTRAINT "micro_lesson_views_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "micro_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "micro_lesson_views" ADD CONSTRAINT "micro_lesson_views_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_questions" ADD CONSTRAINT "session_questions_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "study_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabi" ADD CONSTRAINT "syllabi_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabi" ADD CONSTRAINT "syllabi_sourceMaterialId_fkey" FOREIGN KEY ("sourceMaterialId") REFERENCES "materials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_weeks" ADD CONSTRAINT "syllabus_weeks_syllabusId_fkey" FOREIGN KEY ("syllabusId") REFERENCES "syllabi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_lessons" ADD CONSTRAINT "syllabus_lessons_syllabusId_fkey" FOREIGN KEY ("syllabusId") REFERENCES "syllabi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_lessons" ADD CONSTRAINT "syllabus_lessons_weekId_fkey" FOREIGN KEY ("weekId") REFERENCES "syllabus_weeks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_lesson_topics" ADD CONSTRAINT "syllabus_lesson_topics_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "syllabus_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_lesson_topics" ADD CONSTRAINT "syllabus_lesson_topics_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_lesson_concepts" ADD CONSTRAINT "syllabus_lesson_concepts_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "syllabus_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_lesson_concepts" ADD CONSTRAINT "syllabus_lesson_concepts_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_lesson_objectives" ADD CONSTRAINT "syllabus_lesson_objectives_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "syllabus_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_lesson_objectives" ADD CONSTRAINT "syllabus_lesson_objectives_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "learning_objectives"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_key_dates" ADD CONSTRAINT "syllabus_key_dates_syllabusId_fkey" FOREIGN KEY ("syllabusId") REFERENCES "syllabi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_key_dates" ADD CONSTRAINT "syllabus_key_dates_weekId_fkey" FOREIGN KEY ("weekId") REFERENCES "syllabus_weeks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_key_dates" ADD CONSTRAINT "syllabus_key_dates_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_key_date_topics" ADD CONSTRAINT "syllabus_key_date_topics_keyDateId_fkey" FOREIGN KEY ("keyDateId") REFERENCES "syllabus_key_dates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_key_date_topics" ADD CONSTRAINT "syllabus_key_date_topics_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_key_date_concepts" ADD CONSTRAINT "syllabus_key_date_concepts_keyDateId_fkey" FOREIGN KEY ("keyDateId") REFERENCES "syllabus_key_dates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_key_date_concepts" ADD CONSTRAINT "syllabus_key_date_concepts_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_events" ADD CONSTRAINT "ai_usage_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_events" ADD CONSTRAINT "ai_usage_events_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nps_responses" ADD CONSTRAINT "nps_responses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
┌─────────────────────────────────────────────────────────┐
│  Update available 7.5.0 -> 7.8.0                        │
│  Run the following to update                            │
│    npm i --save-dev prisma@latest                       │
│    npm i @prisma/client@latest                          │
└─────────────────────────────────────────────────────────┘

