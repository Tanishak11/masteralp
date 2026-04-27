import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const courseIdParam = { name: "courseId", in: "path" as const, required: true, schema: { type: "string" } };
const assessmentIdParam = { name: "assessmentId", in: "path" as const, required: true, schema: { type: "string" } };
const jsonBody = (props: Record<string, unknown>, required?: string[]) => ({
  content: { "application/json": { schema: { type: "object", properties: props, ...(required ? { required } : {}) } } },
});

const API_DOCS = {
  openapi: "3.0.3",
  info: {
    title: "MasterAlp API",
    version: "1.0.0",
    description:
      "Adaptive Learning Platform — confidence-based assessments, mastery tracking, AI study plans, and LMS integration.",
    contact: { name: "MasterAlp Team" },
  },
  servers: [{ url: "/", description: "Current instance" }],
  tags: [
    { name: "System", description: "Health, docs, and diagnostics" },
    { name: "Auth", description: "Registration, login, password reset" },
    { name: "Courses", description: "Course CRUD and enrollment" },
    { name: "Assessments", description: "Assessment management and question banks" },
    { name: "Student", description: "Student-facing endpoints" },
    { name: "Professor", description: "Professor analytics and management" },
    { name: "AI", description: "AI-powered features (practice, explanations, grading)" },
    { name: "Study Plans", description: "Personalized study plan generation" },
    { name: "Integration", description: "LMS, MCP, and third-party connections" },
    { name: "User", description: "Profile, preferences, and data management" },
    { name: "Templates", description: "Course templates" },
    { name: "Notifications", description: "Real-time notifications" },
    { name: "Cron", description: "Scheduled jobs (requires CRON_SECRET)" },
    { name: "Search", description: "Global search" },
  ],
  paths: {
    // ── System ──────────────────────────────────
    "/api/health": {
      get: {
        summary: "Health check",
        tags: ["System"],
        responses: {
          200: { description: "Service healthy — includes DB, storage, and AI status" },
          503: { description: "Service unhealthy" },
        },
      },
    },
    "/api/docs": {
      get: { summary: "This OpenAPI specification", tags: ["System"] },
    },

    // ── Auth ────────────────────────────────────
    "/api/auth/register": {
      post: {
        summary: "Register a new user",
        tags: ["Auth"],
        requestBody: jsonBody(
          { name: { type: "string" }, email: { type: "string", format: "email" }, password: { type: "string", minLength: 6 }, role: { type: "string", enum: ["PROFESSOR", "STUDENT"] } },
          ["name", "email", "password", "role"],
        ),
        responses: { 201: { description: "User created" }, 409: { description: "Email already registered" }, 422: { description: "Validation error" } },
      },
    },
    "/api/auth/forgot-password": {
      post: {
        summary: "Request a password reset email",
        tags: ["Auth"],
        requestBody: jsonBody({ email: { type: "string", format: "email" } }, ["email"]),
        responses: { 200: { description: "Reset email sent (or no-op if email unknown)" } },
      },
    },
    "/api/auth/reset-password": {
      post: {
        summary: "Reset password with token",
        tags: ["Auth"],
        requestBody: jsonBody({ token: { type: "string" }, password: { type: "string", minLength: 6 } }, ["token", "password"]),
        responses: { 200: { description: "Password updated" }, 400: { description: "Invalid or expired token" } },
      },
    },

    // ── User ────────────────────────────────────
    "/api/user/profile": {
      patch: {
        summary: "Update current user profile",
        tags: ["User"],
        requestBody: jsonBody({ name: { type: "string" } }, ["name"]),
        security: [{ session: [] }],
      },
    },
    "/api/user/ai-config": {
      get: { summary: "Get user AI provider configuration", tags: ["User"], security: [{ session: [] }] },
      patch: {
        summary: "Update AI provider preferences",
        tags: ["User"],
        requestBody: jsonBody({ provider: { type: "string", enum: ["openai", "anthropic", "gemini"] }, model: { type: "string" } }),
        security: [{ session: [] }],
      },
    },
    "/api/user/onboarding": {
      post: { summary: "Mark onboarding as complete", tags: ["User"], security: [{ session: [] }] },
    },
    "/api/user/delete-account": {
      delete: {
        summary: "Permanently delete account and all associated data (GDPR Art. 17)",
        tags: ["User"],
        security: [{ session: [] }],
        responses: { 200: { description: "Account deleted" }, 429: { description: "Rate limited" } },
      },
    },

    // ── Courses ─────────────────────────────────
    "/api/professor/courses": {
      get: { summary: "List courses owned by the professor", tags: ["Courses"], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}": {
      get: {
        summary: "Get course details",
        tags: ["Courses"],
        parameters: [courseIdParam],
        security: [{ session: [] }],
      },
      patch: {
        summary: "Update course details",
        tags: ["Courses"],
        parameters: [courseIdParam],
        requestBody: jsonBody({ title: { type: "string" }, code: { type: "string" }, term: { type: "string" }, description: { type: "string" }, generateJoinCode: { type: "boolean" } }),
        security: [{ session: [] }],
      },
    },
    "/api/courses/{courseId}/duplicate": {
      post: { summary: "Duplicate a course (copies structure, not student data)", tags: ["Courses"], parameters: [courseIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/students": {
      get: { summary: "List enrolled students", tags: ["Courses"], parameters: [courseIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/students/bulk": {
      post: {
        summary: "Bulk-enroll students via CSV or email list",
        tags: ["Courses"],
        parameters: [courseIdParam],
        security: [{ session: [] }],
      },
    },
    "/api/courses/join": {
      post: {
        summary: "Join a course with a join code (student)",
        tags: ["Courses"],
        requestBody: jsonBody({ joinCode: { type: "string" } }, ["joinCode"]),
        security: [{ session: [] }],
      },
    },
    "/api/courses/{courseId}/summary": {
      get: { summary: "AI-generated course summary", tags: ["Courses", "AI"], parameters: [courseIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/leaderboard": {
      get: { summary: "Course leaderboard (gamification)", tags: ["Courses"], parameters: [courseIdParam], security: [{ session: [] }] },
    },

    // ── Assessments ─────────────────────────────
    "/api/courses/{courseId}/assessments": {
      get: { summary: "List assessments in a course", tags: ["Assessments"], parameters: [courseIdParam], security: [{ session: [] }] },
      post: {
        summary: "Create a new assessment",
        tags: ["Assessments"],
        parameters: [courseIdParam],
        requestBody: jsonBody({
          title: { type: "string" }, type: { type: "string", enum: ["EXAM", "QUIZ", "HOMEWORK", "PRACTICE"] },
          totalPoints: { type: "number" }, timeLimit: { type: "integer", description: "Minutes" },
        }, ["title", "type"]),
        security: [{ session: [] }],
      },
    },
    "/api/courses/{courseId}/assessments/{assessmentId}": {
      get: { summary: "Get assessment details", tags: ["Assessments"], parameters: [courseIdParam, assessmentIdParam], security: [{ session: [] }] },
      patch: { summary: "Update assessment", tags: ["Assessments"], parameters: [courseIdParam, assessmentIdParam], security: [{ session: [] }] },
      delete: { summary: "Delete assessment", tags: ["Assessments"], parameters: [courseIdParam, assessmentIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/assessments/{assessmentId}/questions/{questionId}": {
      patch: { summary: "Update a question", tags: ["Assessments"], parameters: [courseIdParam, assessmentIdParam, { name: "questionId", in: "path", required: true, schema: { type: "string" } }], security: [{ session: [] }] },
      delete: { summary: "Delete a question", tags: ["Assessments"], parameters: [courseIdParam, assessmentIdParam, { name: "questionId", in: "path", required: true, schema: { type: "string" } }], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/assessments/{assessmentId}/questions/import": {
      post: { summary: "Import questions from question bank or file", tags: ["Assessments"], parameters: [courseIdParam, assessmentIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/assessments/{assessmentId}/questions/reorder": {
      patch: { summary: "Reorder questions", tags: ["Assessments"], parameters: [courseIdParam, assessmentIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/assessments/{assessmentId}/policy": {
      get: { summary: "Get assessment retake policy", tags: ["Assessments"], parameters: [courseIdParam, assessmentIdParam], security: [{ session: [] }] },
      patch: { summary: "Update retake policy", tags: ["Assessments"], parameters: [courseIdParam, assessmentIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/assessments/{assessmentId}/stats": {
      get: { summary: "Assessment statistics (score distribution, pass rate)", tags: ["Assessments", "Professor"], parameters: [courseIdParam, assessmentIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/assessments/{assessmentId}/ai-grade": {
      post: { summary: "Trigger AI grading for long-answer responses", tags: ["Assessments", "AI"], parameters: [courseIdParam, assessmentIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/assessments/{assessmentId}/export": {
      get: { summary: "Export assessment results as CSV", tags: ["Assessments"], parameters: [courseIdParam, assessmentIdParam], responses: { 200: { description: "CSV file download" } }, security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/assessments/generate": {
      post: { summary: "AI-generate an assessment from materials or concepts", tags: ["Assessments", "AI"], parameters: [courseIdParam], security: [{ session: [] }] },
    },

    // ── Student assessment flow ────────────────
    "/api/student/assessments/{assessmentId}": {
      get: { summary: "Get assessment info and current attempt (student)", tags: ["Student"], parameters: [assessmentIdParam], security: [{ session: [] }] },
    },
    "/api/student/assessments/{assessmentId}/questions": {
      get: { summary: "Get questions for an active attempt", tags: ["Student"], parameters: [assessmentIdParam], security: [{ session: [] }] },
    },
    "/api/attempts": {
      post: {
        summary: "Start a new assessment attempt",
        tags: ["Student"],
        requestBody: jsonBody({ assessmentId: { type: "string" }, isRetake: { type: "boolean" } }, ["assessmentId"]),
        security: [{ session: [] }],
      },
    },

    // ── Student data ────────────────────────────
    "/api/student/export": {
      get: {
        summary: "Export all student data (GDPR Art. 15 data portability)",
        tags: ["Student", "User"],
        security: [{ session: [] }],
        responses: { 200: { description: "JSON file with profile, enrollments, attempts, mastery, streaks, study plans" }, 429: { description: "Rate limited (3/hr)" } },
      },
    },
    "/api/student/streaks": { get: { summary: "Get current streak data", tags: ["Student"], security: [{ session: [] }] } },
    "/api/student/mastery": { get: { summary: "Get mastery data across courses", tags: ["Student"], security: [{ session: [] }] } },
    "/api/student/gamification": { get: { summary: "Get badges, XP, quests", tags: ["Student"], security: [{ session: [] }] } },
    "/api/student/notifications": { get: { summary: "Get student notifications", tags: ["Student"], security: [{ session: [] }] } },
    "/api/student/interventions": { get: { summary: "Get interventions directed at this student", tags: ["Student"], security: [{ session: [] }] } },
    "/api/student/mastery-paths": { get: { summary: "Get student study plans", tags: ["Student"], security: [{ session: [] }] } },
    "/api/student/practice-score": { post: { summary: "Record a practice session score", tags: ["Student"], security: [{ session: [] }] } },
    "/api/student/boss-round": { post: { summary: "Attempt the boss round challenge", tags: ["Student"], security: [{ session: [] }] } },

    // ── Professor analytics ─────────────────────
    "/api/courses/{courseId}/reports": {
      get: {
        summary: "Generate course analytics report",
        tags: ["Professor"],
        parameters: [courseIdParam, { name: "type", in: "query", schema: { type: "string", enum: ["performance", "mastery", "engagement"] } }],
        security: [{ session: [] }],
      },
    },
    "/api/courses/{courseId}/risk-scores": {
      get: { summary: "Get student risk scores for a course", tags: ["Professor"], parameters: [courseIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/confidence": {
      get: { summary: "Confidence breakdown across assessments", tags: ["Professor"], parameters: [courseIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/mastery": {
      get: { summary: "Per-concept mastery heatmap data", tags: ["Professor"], parameters: [courseIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/grades": {
      get: { summary: "Gradebook for a course", tags: ["Professor"], parameters: [courseIdParam], security: [{ session: [] }] },
    },

    // ── Interventions ───────────────────────────
    "/api/courses/{courseId}/interventions": {
      get: { summary: "List interventions for a course", tags: ["Professor"], parameters: [courseIdParam], security: [{ session: [] }] },
      post: { summary: "Create a single intervention", tags: ["Professor"], parameters: [courseIdParam], security: [{ session: [] }] },
    },
    "/api/courses/{courseId}/interventions/bulk": {
      post: {
        summary: "Send interventions to multiple students",
        tags: ["Professor"],
        parameters: [courseIdParam],
        requestBody: jsonBody({ studentIds: { type: "array", items: { type: "string" } }, type: { type: "string" }, title: { type: "string" }, message: { type: "string" } }, ["studentIds", "type", "title", "message"]),
        security: [{ session: [] }],
      },
    },

    // ── Materials ───────────────────────────────
    "/api/materials": {
      get: { summary: "List materials for the current user", tags: ["Professor"], security: [{ session: [] }] },
      post: { summary: "Create a material record", tags: ["Professor"], security: [{ session: [] }] },
    },
    "/api/materials/upload": {
      post: { summary: "Upload a material file", tags: ["Professor"], security: [{ session: [] }] },
    },
    "/api/materials/{materialId}": {
      get: { summary: "Get material details", tags: ["Professor"], parameters: [{ name: "materialId", in: "path", required: true, schema: { type: "string" } }], security: [{ session: [] }] },
      patch: { summary: "Update material metadata", tags: ["Professor"], parameters: [{ name: "materialId", in: "path", required: true, schema: { type: "string" } }], security: [{ session: [] }] },
      delete: { summary: "Delete a material", tags: ["Professor"], parameters: [{ name: "materialId", in: "path", required: true, schema: { type: "string" } }], security: [{ session: [] }] },
    },
    "/api/materials/generate/quiz": {
      post: { summary: "AI-generate a quiz from material", tags: ["Professor", "AI"], security: [{ session: [] }] },
    },
    "/api/materials/generate/study-plan": {
      post: { summary: "AI-generate a study plan from material", tags: ["Professor", "AI"], security: [{ session: [] }] },
    },

    // ── AI ──────────────────────────────────────
    "/api/practice": {
      post: {
        summary: "Generate AI practice questions",
        tags: ["AI"],
        requestBody: jsonBody({ conceptName: { type: "string" }, difficulty: { type: "string", enum: ["EASY", "MEDIUM", "HARD"] }, count: { type: "integer", minimum: 1, maximum: 5 } }, ["conceptName"]),
        security: [{ session: [] }],
      },
    },
    "/api/explain": {
      post: {
        summary: "Get an AI explanation for a concept",
        tags: ["AI"],
        requestBody: jsonBody({ concept: { type: "string" } }, ["concept"]),
        security: [{ session: [] }],
      },
    },
    "/api/study-plans/generate": {
      post: { summary: "Generate an AI study plan", tags: ["Study Plans"], requestBody: jsonBody({ courseId: { type: "string" } }, ["courseId"]), security: [{ session: [] }] },
    },
    "/api/study-plans/practice": {
      post: { summary: "Get AI practice for a study plan topic", tags: ["Study Plans"], security: [{ session: [] }] },
    },
    "/api/study-plans/practice-test": {
      post: { summary: "Generate a practice test from study plan", tags: ["Study Plans"], security: [{ session: [] }] },
    },
    "/api/study-plans/explain": {
      post: { summary: "AI explanation within study plan context", tags: ["Study Plans"], security: [{ session: [] }] },
    },

    // ── Integration ─────────────────────────────
    "/api/integrations/lms/connect": {
      get: { summary: "Check Canvas LMS connection status", tags: ["Integration"], security: [{ session: [] }] },
      post: {
        summary: "Connect to Canvas LMS (API token or OAuth2)",
        tags: ["Integration"],
        requestBody: jsonBody({ mode: { type: "string", enum: ["token", "oauth"] }, canvasUrl: { type: "string" }, accessToken: { type: "string" } }),
        security: [{ session: [] }],
      },
    },
    "/api/integrations/lms/callback": {
      get: { summary: "OAuth2 callback for Canvas LMS", tags: ["Integration"] },
    },
    "/api/integrations/lms/sync": {
      post: {
        summary: "Trigger LMS sync action (list courses, map, roster sync, grade push)",
        tags: ["Integration"],
        requestBody: jsonBody({ action: { type: "string", enum: ["courses", "map_course", "roster", "grades"] }, canvasCourseId: { type: "string" }, courseId: { type: "string" } }, ["action"]),
        security: [{ session: [] }],
      },
    },
    "/api/mcp": {
      get: { summary: "MCP Server manifest and tool list", tags: ["Integration"] },
      post: {
        summary: "Execute MCP tool call",
        tags: ["Integration"],
        requestBody: jsonBody({ method: { type: "string", enum: ["tools/list", "tools/call"] }, params: { type: "object" } }, ["method"]),
        security: [{ session: [] }],
      },
    },
    "/api/mcp/connection": {
      get: { summary: "Get MCP connection config and API key", tags: ["Integration"], security: [{ session: [] }] },
      post: { summary: "Generate or regenerate MCP API key", tags: ["Integration"], security: [{ session: [] }] },
      delete: { summary: "Revoke MCP access", tags: ["Integration"], security: [{ session: [] }] },
    },

    // ── Templates ───────────────────────────────
    "/api/course-templates": {
      get: { summary: "List available course templates", tags: ["Templates"] },
    },
    "/api/course-templates/{templateId}/apply": {
      post: { summary: "Apply a course template", tags: ["Templates"], parameters: [{ name: "templateId", in: "path", required: true, schema: { type: "string" } }], security: [{ session: [] }] },
    },

    // ── Notifications ───────────────────────────
    "/api/notifications/stream": {
      get: { summary: "Server-Sent Events stream for real-time notifications", tags: ["Notifications"], security: [{ session: [] }], responses: { 200: { description: "text/event-stream" } } },
    },
    "/api/professor/notifications": {
      get: { summary: "Get professor notifications", tags: ["Notifications"], security: [{ session: [] }] },
    },

    // ── Search ──────────────────────────────────
    "/api/search": {
      get: {
        summary: "Global search across courses, assessments, students",
        tags: ["Search"],
        parameters: [{ name: "q", in: "query", required: true, schema: { type: "string" } }],
        security: [{ session: [] }],
      },
    },

    // ── Cron ────────────────────────────────────
    "/api/cron/streak-reset": { post: { summary: "Reset stale streaks (daily)", tags: ["Cron"], security: [{ bearer: [] }] } },
    "/api/cron/assessment-close": { post: { summary: "Close expired assessments and auto-submit (every 5 min)", tags: ["Cron"], security: [{ bearer: [] }] } },
    "/api/cron/weekly-digest": { post: { summary: "Send weekly digest emails (Monday 9 AM)", tags: ["Cron"], security: [{ bearer: [] }] } },
  },
  components: {
    securitySchemes: {
      session: {
        type: "apiKey",
        in: "cookie",
        name: "next-auth.session-token",
        description: "NextAuth session cookie — automatically set after login",
      },
      bearer: {
        type: "http",
        scheme: "bearer",
        description: "CRON_SECRET for scheduled job authentication",
      },
    },
  },
};

export async function GET() {
  return NextResponse.json(API_DOCS, {
    headers: {
      "Cache-Control": "public, max-age=3600",
    },
  });
}
