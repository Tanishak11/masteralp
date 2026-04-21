# MasterAlp — Code Map

> **Last generated:** 2026-04-10 05:06:25 UTC

---

## Pages (70)

| Route | File |
|-------|------|
| `/(marketing)` | `src/app/(marketing)/page.tsx` |
| `/admin/audit-log` | `src/app/admin/audit-log/page.tsx` |
| `/admin/compliance` | `src/app/admin/compliance/page.tsx` |
| `/admin/courses` | `src/app/admin/courses/page.tsx` |
| `/admin/integrations` | `src/app/admin/integrations/page.tsx` |
| `/admin/overview` | `src/app/admin/overview/page.tsx` |
| `/admin/settings` | `src/app/admin/settings/page.tsx` |
| `/admin/users` | `src/app/admin/users/page.tsx` |
| `/contact` | `src/app/(marketing)/contact/page.tsx` |
| `/dashboard` | `src/app/dashboard/page.tsx` |
| `/features` | `src/app/(marketing)/features/page.tsx` |
| `/for-professors` | `src/app/(marketing)/for-professors/page.tsx` |
| `/for-students` | `src/app/(marketing)/for-students/page.tsx` |
| `/forgot-password` | `src/app/(auth)/forgot-password/page.tsx` |
| `/login` | `src/app/(auth)/login/page.tsx` |
| `/offline` | `src/app/offline/page.tsx` |
| `/onboarding` | `src/app/onboarding/page.tsx` |
| `/pricing` | `src/app/(marketing)/pricing/page.tsx` |
| `/professor/assessments` | `src/app/professor/assessments/page.tsx` |
| `/professor/courses` | `src/app/professor/courses/page.tsx` |
| `/professor/courses/:courseId` | `src/app/professor/courses/[courseId]/page.tsx` |
| `/professor/courses/:courseId/analytics` | `src/app/professor/courses/[courseId]/analytics/page.tsx` |
| `/professor/courses/:courseId/assessments` | `src/app/professor/courses/[courseId]/assessments/page.tsx` |
| `/professor/courses/:courseId/assessments/:assessmentId` | `src/app/professor/courses/[courseId]/assessments/[assessmentId]/page.tsx` |
| `/professor/courses/:courseId/assessments/:assessmentId/policy` | `src/app/professor/courses/[courseId]/assessments/[assessmentId]/policy/page.tsx` |
| `/professor/courses/:courseId/assessments/:assessmentId/submissions` | `src/app/professor/courses/[courseId]/assessments/[assessmentId]/submissions/page.tsx` |
| `/professor/courses/:courseId/assessments/new` | `src/app/professor/courses/[courseId]/assessments/new/page.tsx` |
| `/professor/courses/:courseId/compare` | `src/app/professor/courses/[courseId]/compare/page.tsx` |
| `/professor/courses/:courseId/confidence` | `src/app/professor/courses/[courseId]/confidence/page.tsx` |
| `/professor/courses/:courseId/mastery` | `src/app/professor/courses/[courseId]/mastery/page.tsx` |
| `/professor/courses/:courseId/materials` | `src/app/professor/courses/[courseId]/materials/page.tsx` |
| `/professor/courses/:courseId/settings` | `src/app/professor/courses/[courseId]/settings/page.tsx` |
| `/professor/courses/:courseId/students` | `src/app/professor/courses/[courseId]/students/page.tsx` |
| `/professor/courses/:courseId/students/:studentId` | `src/app/professor/courses/[courseId]/students/[studentId]/page.tsx` |
| `/professor/courses/:courseId/taxonomy` | `src/app/professor/courses/[courseId]/taxonomy/page.tsx` |
| `/professor/courses/new` | `src/app/professor/courses/new/page.tsx` |
| `/professor/insights` | `src/app/professor/insights/page.tsx` |
| `/professor/interventions` | `src/app/professor/interventions/page.tsx` |
| `/professor/materials` | `src/app/professor/materials/page.tsx` |
| `/professor/materials/:materialId` | `src/app/professor/materials/[materialId]/page.tsx` |
| `/professor/overview` | `src/app/professor/overview/page.tsx` |
| `/professor/question-bank` | `src/app/professor/question-bank/page.tsx` |
| `/professor/retakes` | `src/app/professor/retakes/page.tsx` |
| `/professor/settings` | `src/app/professor/settings/page.tsx` |
| `/professor/students` | `src/app/professor/students/page.tsx` |
| `/register` | `src/app/(auth)/register/page.tsx` |
| `/reset-password` | `src/app/(auth)/reset-password/page.tsx` |
| `/security` | `src/app/(marketing)/security/page.tsx` |
| `/student/assessments` | `src/app/student/assessments/page.tsx` |
| `/student/assessments/:assessmentId` | `src/app/student/assessments/[assessmentId]/page.tsx` |
| `/student/assessments/:assessmentId/results/:attemptId` | `src/app/student/assessments/[assessmentId]/results/[attemptId]/page.tsx` |
| `/student/assessments/:assessmentId/study-plan/:attemptId` | `src/app/student/assessments/[assessmentId]/study-plan/[attemptId]/page.tsx` |
| `/student/assessments/:assessmentId/take/:attemptId` | `src/app/student/assessments/[assessmentId]/take/[attemptId]/page.tsx` |
| `/student/courses` | `src/app/student/courses/page.tsx` |
| `/student/courses/:courseId` | `src/app/student/courses/[courseId]/page.tsx` |
| `/student/dashboard` | `src/app/student/dashboard/page.tsx` |
| `/student/join` | `src/app/student/join/page.tsx` |
| `/student/materials` | `src/app/student/materials/page.tsx` |
| `/student/materials/:materialId` | `src/app/student/materials/[materialId]/page.tsx` |
| `/student/materials/generate` | `src/app/student/materials/generate/page.tsx` |
| `/student/messages` | `src/app/student/messages/page.tsx` |
| `/student/progress` | `src/app/student/progress/page.tsx` |
| `/student/retakes` | `src/app/student/retakes/page.tsx` |
| `/student/settings` | `src/app/student/settings/page.tsx` |
| `/student/study-plan` | `src/app/student/study-plan/page.tsx` |
| `/student/study-plan/focus` | `src/app/student/study-plan/focus/page.tsx` |
| `/student/study-plan/insights` | `src/app/student/study-plan/insights/page.tsx` |
| `/student/study-plan/practice` | `src/app/student/study-plan/practice/page.tsx` |
| `/student/study-plan/progress` | `src/app/student/study-plan/progress/page.tsx` |
| `/verify-email` | `src/app/(auth)/verify-email/page.tsx` |

---

## API Routes (99)

| Route | Methods | File |
|-------|---------|------|
| `/api/attempts` | POST | `src/app/api/attempts/route.ts` |
| `/api/attempts/:attemptId/submit` | POST | `src/app/api/attempts/[attemptId]/submit/route.ts` |
| `/api/auth/*` | POST | `src/app/api/auth/[...nextauth]/route.ts` |
| `/api/auth/forgot-password` | POST | `src/app/api/auth/forgot-password/route.ts` |
| `/api/auth/register` | POST | `src/app/api/auth/register/route.ts` |
| `/api/auth/resend-verification` | POST | `src/app/api/auth/resend-verification/route.ts` |
| `/api/auth/reset-password` | POST | `src/app/api/auth/reset-password/route.ts` |
| `/api/auth/verify-email` | POST | `src/app/api/auth/verify-email/route.ts` |
| `/api/contact` | POST | `src/app/api/contact/route.ts` |
| `/api/course-templates` | GET | `src/app/api/course-templates/route.ts` |
| `/api/course-templates/:templateId/apply` | POST | `src/app/api/course-templates/[templateId]/apply/route.ts` |
| `/api/courses` | GET, POST | `src/app/api/courses/route.ts` |
| `/api/courses/:courseId` | GET, PATCH | `src/app/api/courses/[courseId]/route.ts` |
| `/api/courses/:courseId/assessments` | GET, POST | `src/app/api/courses/[courseId]/assessments/route.ts` |
| `/api/courses/:courseId/assessments/:assessmentId` | GET, PATCH, DELETE | `src/app/api/courses/[courseId]/assessments/[assessmentId]/route.ts` |
| `/api/courses/:courseId/assessments/:assessmentId/ai-grade` | POST | `src/app/api/courses/[courseId]/assessments/[assessmentId]/ai-grade/route.ts` |
| `/api/courses/:courseId/assessments/:assessmentId/export` | GET | `src/app/api/courses/[courseId]/assessments/[assessmentId]/export/route.ts` |
| `/api/courses/:courseId/assessments/:assessmentId/policy` | PATCH | `src/app/api/courses/[courseId]/assessments/[assessmentId]/policy/route.ts` |
| `/api/courses/:courseId/assessments/:assessmentId/questions` | POST | `src/app/api/courses/[courseId]/assessments/[assessmentId]/questions/route.ts` |
| `/api/courses/:courseId/assessments/:assessmentId/questions/:questionId` | PATCH, DELETE | `src/app/api/courses/[courseId]/assessments/[assessmentId]/questions/[questionId]/route.ts` |
| `/api/courses/:courseId/assessments/:assessmentId/questions/import` | POST | `src/app/api/courses/[courseId]/assessments/[assessmentId]/questions/import/route.ts` |
| `/api/courses/:courseId/assessments/:assessmentId/questions/reorder` | PUT | `src/app/api/courses/[courseId]/assessments/[assessmentId]/questions/reorder/route.ts` |
| `/api/courses/:courseId/assessments/:assessmentId/stats` | GET | `src/app/api/courses/[courseId]/assessments/[assessmentId]/stats/route.ts` |
| `/api/courses/:courseId/assessments/generate` | POST | `src/app/api/courses/[courseId]/assessments/generate/route.ts` |
| `/api/courses/:courseId/confidence` | GET | `src/app/api/courses/[courseId]/confidence/route.ts` |
| `/api/courses/:courseId/duplicate` | POST | `src/app/api/courses/[courseId]/duplicate/route.ts` |
| `/api/courses/:courseId/grades` | GET | `src/app/api/courses/[courseId]/grades/route.ts` |
| `/api/courses/:courseId/interventions` | GET, POST | `src/app/api/courses/[courseId]/interventions/route.ts` |
| `/api/courses/:courseId/interventions/:interventionId` | PATCH | `src/app/api/courses/[courseId]/interventions/[interventionId]/route.ts` |
| `/api/courses/:courseId/interventions/bulk` | POST | `src/app/api/courses/[courseId]/interventions/bulk/route.ts` |
| `/api/courses/:courseId/leaderboard` | GET | `src/app/api/courses/[courseId]/leaderboard/route.ts` |
| `/api/courses/:courseId/mastery` | GET | `src/app/api/courses/[courseId]/mastery/route.ts` |
| `/api/courses/:courseId/materials` | GET, POST | `src/app/api/courses/[courseId]/materials/route.ts` |
| `/api/courses/:courseId/reports` | GET, POST | `src/app/api/courses/[courseId]/reports/route.ts` |
| `/api/courses/:courseId/risk-scores` | GET | `src/app/api/courses/[courseId]/risk-scores/route.ts` |
| `/api/courses/:courseId/students` | GET, POST | `src/app/api/courses/[courseId]/students/route.ts` |
| `/api/courses/:courseId/students/bulk` | POST | `src/app/api/courses/[courseId]/students/bulk/route.ts` |
| `/api/courses/:courseId/summary` | POST | `src/app/api/courses/[courseId]/summary/route.ts` |
| `/api/courses/:courseId/taxonomy` | GET, POST | `src/app/api/courses/[courseId]/taxonomy/route.ts` |
| `/api/courses/join` | POST | `src/app/api/courses/join/route.ts` |
| `/api/cron/assessment-close` | — | `src/app/api/cron/assessment-close/route.ts` |
| `/api/cron/streak-reset` | — | `src/app/api/cron/streak-reset/route.ts` |
| `/api/cron/weekly-digest` | — | `src/app/api/cron/weekly-digest/route.ts` |
| `/api/docs` | GET | `src/app/api/docs/route.ts` |
| `/api/explain` | POST | `src/app/api/explain/route.ts` |
| `/api/health` | GET | `src/app/api/health/route.ts` |
| `/api/integrations/lms/callback` | GET | `src/app/api/integrations/lms/callback/route.ts` |
| `/api/integrations/lms/connect` | GET, POST | `src/app/api/integrations/lms/connect/route.ts` |
| `/api/integrations/lms/sync` | POST | `src/app/api/integrations/lms/sync/route.ts` |
| `/api/materials` | GET | `src/app/api/materials/route.ts` |
| `/api/materials/:materialId` | GET, PATCH, DELETE | `src/app/api/materials/[materialId]/route.ts` |
| `/api/materials/:materialId/link` | POST | `src/app/api/materials/[materialId]/link/route.ts` |
| `/api/materials/:materialId/usage` | GET | `src/app/api/materials/[materialId]/usage/route.ts` |
| `/api/materials/coverage` | GET | `src/app/api/materials/coverage/route.ts` |
| `/api/materials/explore` | GET | `src/app/api/materials/explore/route.ts` |
| `/api/materials/folders` | GET, POST | `src/app/api/materials/folders/route.ts` |
| `/api/materials/generate/quiz` | POST | `src/app/api/materials/generate/quiz/route.ts` |
| `/api/materials/generate/study-plan` | POST | `src/app/api/materials/generate/study-plan/route.ts` |
| `/api/materials/professor-materials` | GET | `src/app/api/materials/professor-materials/route.ts` |
| `/api/materials/recommendations` | GET | `src/app/api/materials/recommendations/route.ts` |
| `/api/materials/upload` | POST | `src/app/api/materials/upload/route.ts` |
| `/api/materials/upload/finalize` | POST | `src/app/api/materials/upload/finalize/route.ts` |
| `/api/materials/upload/signed-url` | POST | `src/app/api/materials/upload/signed-url/route.ts` |
| `/api/mcp` | GET, POST | `src/app/api/mcp/route.ts` |
| `/api/mcp/connection` | GET, POST, DELETE | `src/app/api/mcp/connection/route.ts` |
| `/api/notifications/stream` | GET | `src/app/api/notifications/stream/route.ts` |
| `/api/practice` | POST | `src/app/api/practice/route.ts` |
| `/api/professor/courses` | GET | `src/app/api/professor/courses/route.ts` |
| `/api/professor/notifications` | GET, PATCH | `src/app/api/professor/notifications/route.ts` |
| `/api/remediation/:planId/complete` | POST | `src/app/api/remediation/[planId]/complete/route.ts` |
| `/api/retakes` | GET, POST | `src/app/api/retakes/route.ts` |
| `/api/retakes/:retakeId/approve` | POST | `src/app/api/retakes/[retakeId]/approve/route.ts` |
| `/api/retakes/:retakeId/start` | POST | `src/app/api/retakes/[retakeId]/start/route.ts` |
| `/api/search` | GET | `src/app/api/search/route.ts` |
| `/api/student/assessments/:assessmentId` | GET | `src/app/api/student/assessments/[assessmentId]/route.ts` |
| `/api/student/assessments/:assessmentId/questions` | GET | `src/app/api/student/assessments/[assessmentId]/questions/route.ts` |
| `/api/student/boss-round` | GET, POST | `src/app/api/student/boss-round/route.ts` |
| `/api/student/export` | GET | `src/app/api/student/export/route.ts` |
| `/api/student/gamification` | GET | `src/app/api/student/gamification/route.ts` |
| `/api/student/interventions` | GET, POST, PATCH | `src/app/api/student/interventions/route.ts` |
| `/api/student/interventions/courses` | GET | `src/app/api/student/interventions/courses/route.ts` |
| `/api/student/mastery` | GET | `src/app/api/student/mastery/route.ts` |
| `/api/student/micro-lessons` | GET, POST, PATCH | `src/app/api/student/micro-lessons/route.ts` |
| `/api/student/missions/:missionId/items/:itemId` | PATCH | `src/app/api/student/missions/[missionId]/items/[itemId]/route.ts` |
| `/api/student/notifications` | GET, PATCH | `src/app/api/student/notifications/route.ts` |
| `/api/student/practice-grade` | POST | `src/app/api/student/practice-grade/route.ts` |
| `/api/student/practice-score` | POST | `src/app/api/student/practice-score/route.ts` |
| `/api/student/quests` | GET | `src/app/api/student/quests/route.ts` |
| `/api/student/streaks` | GET | `src/app/api/student/streaks/route.ts` |
| `/api/student/study-plan/smart` | GET | `src/app/api/student/study-plan/smart/route.ts` |
| `/api/student/study-plans` | GET | `src/app/api/student/study-plans/route.ts` |
| `/api/study-plans/explain` | POST | `src/app/api/study-plans/explain/route.ts` |
| `/api/study-plans/generate` | POST | `src/app/api/study-plans/generate/route.ts` |
| `/api/study-plans/practice` | POST | `src/app/api/study-plans/practice/route.ts` |
| `/api/study-plans/practice-test` | POST | `src/app/api/study-plans/practice-test/route.ts` |
| `/api/user/ai-config` | GET, PUT | `src/app/api/user/ai-config/route.ts` |
| `/api/user/delete-account` | DELETE | `src/app/api/user/delete-account/route.ts` |
| `/api/user/onboarding` | POST | `src/app/api/user/onboarding/route.ts` |
| `/api/user/profile` | PATCH | `src/app/api/user/profile/route.ts` |

---

## Services (40)

| Module | File |
|--------|------|
| ai-grading | `src/lib/services/ai-grading.ts` |
| analytics | `src/lib/services/analytics.ts` |
| assessable-units | `src/lib/services/assessable-units.ts` |
| assessment-generation | `src/lib/services/assessment-generation.ts` |
| assessment-quality | `src/lib/services/assessment-quality.ts` |
| boss-round | `src/lib/services/boss-round.ts` |
| calibration-feedback | `src/lib/services/calibration-feedback.ts` |
| chunking | `src/lib/services/chunking.ts` |
| cold-start-plan | `src/lib/services/cold-start-plan.ts` |
| confidence | `src/lib/services/confidence.ts` |
| content-intelligence | `src/lib/services/content-intelligence.ts` |
| diagnostics | `src/lib/services/diagnostics.ts` |
| error-classifier | `src/lib/services/error-classifier.ts` |
| error-targeting | `src/lib/services/error-targeting.ts` |
| event-bus | `src/lib/services/event-bus.ts` |
| events | `src/lib/services/events.ts` |
| gamification-scoring | `src/lib/services/gamification-scoring.ts` |
| interventions | `src/lib/services/interventions.ts` |
| lms | `src/lib/services/lms.ts` |
| mastery | `src/lib/services/mastery.ts` |
| material-analysis | `src/lib/services/material-analysis.ts` |
| material-graph | `src/lib/services/material-graph.ts` |
| material-grounding | `src/lib/services/material-grounding.ts` |
| materialize-attempt | `src/lib/services/materialize-attempt.ts` |
| materials | `src/lib/services/materials.ts` |
| micro-lessons | `src/lib/services/micro-lessons.ts` |
| practice-session | `src/lib/services/practice-session.ts` |
| question-hygiene | `src/lib/services/question-hygiene.ts` |
| remediation | `src/lib/services/remediation.ts` |
| reports | `src/lib/services/reports.ts` |
| retakes | `src/lib/services/retakes.ts` |
| retrieval | `src/lib/services/retrieval.ts` |
| risk-scoring | `src/lib/services/risk-scoring.ts` |
| scoring | `src/lib/services/scoring.ts` |
| streaks | `src/lib/services/streaks.ts` |
| study-plan-freshness | `src/lib/services/study-plan-freshness.ts` |
| study-plan-intelligence | `src/lib/services/study-plan-intelligence.ts` |
| study-plan | `src/lib/services/study-plan.ts` |
| text-extraction | `src/lib/services/text-extraction.ts` |
| upload-signing | `src/lib/services/upload-signing.ts` |

---

## Component Folders (5)

| Folder | Files |
|--------|-------|
| `features/` | 65 |
| `layout/` | 17 |
| `marketing/` | 1 |
| `pwa/` | 1 |
| `ui/` | 32 |
