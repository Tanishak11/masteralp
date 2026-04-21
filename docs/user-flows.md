# MasterAlp — User Flows

> **Last generated:** 2026-04-10 05:06:25 UTC

This document describes the end-to-end user experience for each role in MasterAlp.

---

## Professor Flow

### Login & Access
- Professors sign in at `/login` with email and password
- After authentication, they are redirected to `/professor/courses`
- Session includes role (`PROFESSOR`) used for API authorization

### Main Dashboard — Course List
- `/professor/courses` shows all courses the professor teaches
- Each course card links to the course workspace
- Professors can create new courses or duplicate existing ones

### Key Actions

**Course Setup:**
1. Create a course with name, description, and settings
2. Define the course taxonomy: topics → concepts → learning objectives
3. Upload materials (PDFs, documents, slides) organized in folders
4. Generate a join code for student self-enrollment or bulk-invite students

**Assessment Creation:**
1. Navigate to a course → Assessments → New Assessment
2. Choose type (quiz, exam, or benchmark)
3. Add questions manually, from the question bank, or via AI generation
4. Tag questions with concepts and learning objectives
5. Set policy: due date, time limit, number of attempts
6. Configure retake/recovery policy
7. Publish the assessment

**Grading & Review:**
1. View submissions for each assessment
2. Auto-grading for objective questions; manual review for open-ended
3. AI-assisted grading available for short/long answer questions
4. Export grades as CSV

**Analytics & Monitoring:**
1. **Mastery Heatmap** (`/mastery`) — Grid showing per-student, per-concept mastery levels
2. **Confidence Signals** (`/confidence`) — Identifies overconfident mistakes vs. knowledge gaps
3. **Risk Scores** — Flags students at risk of falling behind
4. **Student Detail** — Deep dive into individual student performance
5. **Student Comparison** — Side-by-side comparison of student progress

**Interventions:**
1. Select struggling students from analytics
2. Send targeted messages (review topic, practice concept, office hours, general)
3. Bulk interventions for multiple students at once

**Retake Management:**
1. Review incoming retake requests
2. Approve or reject with optional feedback
3. Configure course-level retake policies

### Outputs & Reports
- Grade exports (CSV)
- Analytics reports
- AI-powered course insights/summaries
- Notification stream for student submissions and retake requests

---

## Student Flow

### Login & Access
- Students sign in at `/login` or register at `/register`
- New students go through an onboarding flow (`/onboarding`)
- After authentication, redirected to `/student/dashboard`

### Main Dashboard
- `/student/dashboard` displays:
  - Current study streak and XP
  - Upcoming assessments with due dates
  - Recent mastery progress
  - Active study plan missions
  - Course enrollment summary

### Key Actions

**Course Enrollment:**
1. Navigate to `/student/join`
2. Enter a join code provided by the professor
3. Course appears in the student's course list

**Taking Assessments:**
1. Go to Assessments → select an available assessment
2. Answer each question AND rate confidence (very low → very high)
3. Submit the attempt
4. View results with per-question feedback
5. See updated mastery levels after grading

**Study Plans & Practice:**
1. AI generates a personalized study plan based on mastery data
2. Study plan contains missions (misconception correction, practice drills, gap filling, review)
3. Each mission has items: read explanations, answer practice questions, review materials, confidence checks
4. Complete items to earn XP and maintain streaks
5. Get AI-generated concept explanations on demand
6. Practice with AI-generated questions tailored to weak areas

**Retake Requests:**
1. Navigate to Retakes
2. Submit a retake request for a specific assessment
3. Complete required remediation plan (if set by policy)
4. Wait for professor approval
5. Take the retake version

**Progress Tracking:**
1. View mastery levels per concept and topic (NOT_STARTED → MASTERED)
2. Track calibration score (how well confidence matches actual performance)
3. Monitor streak data and gamification progress (badges, quests, boss rounds)

### Outputs & Notifications
- Mastery dashboards
- Study plan progress
- XP, badges, and streak achievements
- Messages/interventions from professors
- Assessment results and feedback
- GDPR data export available in settings

---

## Admin Flow

### Login & Access
- Admins sign in at `/login` with a UNIVERSITY_ADMIN account
- Redirected to `/admin/overview`

### Main Dashboard — Overview
- `/admin/overview` shows aggregate platform metrics:
  - Total users, courses, assessments
  - Active students and engagement trends
  - System health indicators

### Key Actions

**User Management:**
1. Navigate to `/admin/users`
2. View all users in a searchable, sortable table
3. Edit user roles (promote/demote)
4. View user activity and enrollment data

**Audit Log:**
1. Navigate to `/admin/audit-log`
2. Review timestamped log of system actions
3. Filter by user, action type, date range
4. Paginated for large datasets

**Integrations:**
1. Navigate to `/admin/integrations`
2. Connect external systems (Canvas LMS, Blackboard, Moodle)
3. Configure sync jobs for roster and grade data
4. Monitor sync status and troubleshoot failures

**Compliance:**
1. Navigate to `/admin/compliance`
2. Track institutional compliance requirements
3. Review data handling and privacy settings

**Course Oversight:**
1. Navigate to `/admin/courses`
2. View all courses across the institution
3. Monitor course activity and enrollment

### Outputs & Reports
- Platform-wide analytics
- Audit trail for regulatory compliance
- Integration sync logs
- User management reports
