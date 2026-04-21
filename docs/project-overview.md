# MasterAlp — Project Overview

> **Last generated:** 2026-04-10 05:06:25 UTC

MasterAlp is an adaptive learning platform that connects professors, students, and university administrators. It goes beyond traditional LMS tools by using **confidence-aware grading**, **misconception detection**, and **AI-generated study plans** to help students learn more effectively and help professors identify who needs help.

---

## Quick Stats

| Metric | Count |
|--------|-------|
| API Routes | 99 |
| Pages | 70 |
| Database Models | 62 |
| Enums | 35 |
| Service Modules | 40 |
| Component Folders | 5 |

---

## What the Project Does

MasterAlp lets professors create courses and assessments, then tracks how well students understand each concept — not just whether they got the right answer, but whether they were *confident* in that answer. This lets the system detect misconceptions (confident but wrong) versus knowledge gaps (unsure and wrong), and adapt study plans accordingly.

Students get personalized study missions, practice questions, and AI explanations. Professors get analytics dashboards showing mastery heatmaps, risk scores, and confidence signals across their class. Admins manage users, audit logs, and institutional compliance.

---

## Main Features

**For Professors:**
- Create and manage courses with structured topics, concepts, and learning objectives
- Build assessments (quizzes, exams, benchmarks) with a question bank and AI generation
- View per-student and per-concept mastery analytics with heatmaps
- Detect misconceptions through confidence signal analysis
- Send targeted interventions and messages to struggling students
- Manage retake/recovery policies and approve retake requests
- Export grades and analytics reports
- Upload and organize course materials (PDFs, documents, slides)

**For Students:**
- Take assessments with confidence ratings (very low → very high)
- Receive personalized AI-generated study plans with daily missions
- Practice with AI-generated questions and get concept explanations
- Track mastery progress across topics and concepts
- Request assessment retakes through a structured workflow
- Earn XP, badges, and maintain study streaks (gamification)
- Self-enroll in courses using join codes

**For Admins (University):**
- View aggregate platform metrics
- Manage users and edit roles
- Review audit logs
- Configure LMS integrations (Canvas, Blackboard, Moodle)
- Track institutional compliance

---

## Important Folders and Files

| Path | Purpose |
|------|---------|
| `src/app/` | Next.js App Router — all pages and API routes |
| `src/app/(auth)/` | Login, register, password reset, email verification |
| `src/app/professor/` | Professor dashboard, courses, assessments, analytics |
| `src/app/student/` | Student dashboard, study plans, progress, retakes |
| `src/app/admin/` | Admin dashboard, user management, audit log |
| `src/app/api/` | 99 REST API endpoints |
| `src/components/` | Reusable UI components (shadcn/ui + feature-specific) |
| `src/lib/services/` | Core business logic (40 modules) |
| `src/lib/ai/` | AI provider abstraction (OpenAI, Anthropic, Gemini) |
| `src/lib/auth.ts` | NextAuth v5 configuration |
| `src/lib/db.ts` | Prisma client singleton |
| `prisma/schema.prisma` | Database schema (62 models) |
| `prisma/seed.ts` | Demo data seeding script |

For a complete file map, see [code-map.md](code-map.md).

---

## Key API Routes

- **attempts** — 2 endpoints
- **auth** — 6 endpoints
- **contact** — 1 endpoints
- **course-templates** — 2 endpoints
- **courses** — 29 endpoints
- **cron** — 3 endpoints
- **docs** — 1 endpoints
- **explain** — 1 endpoints
- **health** — 1 endpoints
- **integrations** — 3 endpoints
- **materials** — 14 endpoints
- **mcp** — 2 endpoints
- **notifications** — 1 endpoints
- **practice** — 1 endpoints
- **professor** — 2 endpoints
- **remediation** — 1 endpoints
- **retakes** — 3 endpoints
- **search** — 1 endpoints
- **student** — 17 endpoints
- **study-plans** — 4 endpoints
- **user** — 4 endpoints

---

## Database Models (62)

`University`, `User`, `Course`, `Enrollment`, `Topic`, `Concept`, `ConceptPrerequisite`, `Chapter`, `LearningObjective`, `Assessment`, `AssessmentGenerationConfig`, `AssessmentPolicy`, `QuestionBank`, `QuestionBankEntry`, `Question`, `QuestionTopic`, `QuestionConcept`, `QuestionChapter`, `QuestionObjective`, `AssessmentAttempt`, `AttemptResponse`, `DiagnosticProfile`, `RemediationPlan`, `RetakeVersion`, `GradeRecoveryRecord`, `CourseMaterial`, `MaterialFolder`, `Material`, `MaterialChunk`, `MaterialProcessingJob`, `MaterialRelationship`, `GeneratedContent`, `GeneratedContentSource`, `MaterialInsight`, `MaterialTopicEntry`, `MaterialConceptEntry`, `AssessmentMaterial`, `StudyPlanMaterial`, `ConceptMastery`, `TopicMastery`, `StudyPlan`, `StudyMission`, `StudyMissionItem`, `StudentStreak`, `Intervention`, `LearningEvent`, `Integration`, `SyncJob`, `Report`, `XpEvent`, `StudentXp`, `Badge`, `StudentBadge`, `PracticeResponse`, `CalibrationScore`, `TopicReadiness`, `OverallReadiness`, `GamificationStreak`, `QuestProgress`, `BossRoundAttempt`, `MicroLesson`, `MicroLessonView`

---

## Authentication and User Roles

MasterAlp uses **NextAuth v5** with a credentials provider (email + password, bcrypt hashing) and JWT sessions. There are four roles:

| Role | Access | Description |
|------|--------|-------------|
| `UNIVERSITY_ADMIN` | `/admin/*` | Manage users, audit logs, integrations, compliance |
| `PROFESSOR` | `/professor/*` | Create courses, assessments, view analytics |
| `TEACHING_ASSISTANT` | `/professor/*` | Same access as Professor |
| `STUDENT` | `/student/*` | Take assessments, study plans, track progress |

---

## Where Each Role's Flow Lives in the Code

- **Professor flow:** `src/app/professor/` (pages) + `src/app/api/courses/`, `/api/professor/` (APIs) + `src/lib/services/`
- **Student flow:** `src/app/student/` (pages) + `src/app/api/student/`, `/api/attempts/`, `/api/study-plans/`, `/api/retakes/` (APIs)
- **Admin flow:** `src/app/admin/` (pages) + `src/app/api/admin/` (APIs)

For detailed user flows, see [user-flows.md](user-flows.md).

---

## How the App Starts and Data Flows

1. **Entry:** Next.js App Router serves `src/app/layout.tsx` → routing based on URL
2. **Auth check:** Middleware and page-level session checks redirect unauthenticated users to `/login`
3. **Role routing:** After login, `/dashboard` redirects to the role-specific dashboard
4. **Data fetching:** Pages use React Query to call API routes → API routes use `requireAuth()` → Prisma for DB
5. **AI features:** Route through `src/lib/ai/provider.ts` to OpenAI, Anthropic, or Gemini
6. **Real-time:** Server-sent events via `/api/notifications/stream`
7. **Cron:** Streak resets (daily), assessment closing (daily), weekly digest emails

---

## Known Gaps and TODOs

- No automated API documentation (endpoints documented manually)
- Teaching Assistant role has limited UI differentiation from Professor
- LMS integrations have varying completeness — Canvas is most developed
- Offline/PWA support is in early stages
- Test coverage is likely incomplete
- Email verification is optional (should be enabled in production)
- Rate limiting defaults to in-memory (doesn't scale across instances)
