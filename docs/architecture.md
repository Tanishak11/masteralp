# MasterAlp — Architecture

> **Last generated:** 2026-04-10 05:06:25 UTC

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router, React 19, Turbopack) |
| Language | TypeScript (strict mode) |
| Database | PostgreSQL + Prisma 7 ORM |
| Authentication | NextAuth v5 (credentials + JWT sessions) |
| Styling | Tailwind CSS 4 + shadcn/ui |
| State (server) | React Query (TanStack) v5 |
| State (client) | Zustand v5 |
| AI | OpenAI, Anthropic Claude, Google Gemini (abstracted) |
| Storage | Supabase Storage / Google Cloud Storage / local |
| Email | Resend / SendGrid |
| Monitoring | Sentry |
| Deployment | Vercel, Docker, or self-hosted |

---

## System Architecture

```
┌─────────────────────────────────────────────────┐
│                  Browser (React 19)              │
│  ┌───────────┐  ┌───────────┐  ┌──────────────┐│
│  │ Professor  │  │  Student   │  │    Admin     ││
│  │   Pages    │  │   Pages    │  │    Pages     ││
│  └─────┬─────┘  └─────┬─────┘  └──────┬───────┘│
│        │               │               │        │
│  ┌─────┴───────────────┴───────────────┴─────┐  │
│  │      React Query + Zustand State Mgmt     │  │
│  └─────────────────────┬─────────────────────┘  │
└────────────────────────┼────────────────────────┘
                         │ HTTP (REST)
┌────────────────────────┼────────────────────────┐
│              Next.js API Routes (90+)            │
│  ┌─────────────────────┴─────────────────────┐  │
│  │   requireAuth() middleware + Zod validation│  │
│  └─────────────────────┬─────────────────────┘  │
│                        │                         │
│  ┌──────────┐  ┌───────┴──────┐  ┌───────────┐ │
│  │ Services  │  │  AI Provider │  │   Email    │ │
│  │ (mastery, │  │  (OpenAI /   │  │ (Resend / │ │
│  │  scoring, │  │  Claude /    │  │ SendGrid) │ │
│  │  study    │  │  Gemini)     │  │           │ │
│  │  plans)   │  └──────────────┘  └───────────┘ │
│  └─────┬────┘                                    │
│        │                                         │
│  ┌─────┴──────────────────────────────────────┐ │
│  │         Prisma ORM (100+ models)           │ │
│  └─────────────────────┬──────────────────────┘ │
└────────────────────────┼────────────────────────┘
                         │
                ┌────────┴────────┐
                │   PostgreSQL    │
                └─────────────────┘
```

---

## Request Flow

1. **Browser** sends HTTP request to an API route
2. **API route** calls `requireAuth()` to verify JWT session and check role
3. **Validation** — request body parsed and validated with Zod schemas
4. **Service layer** executes business logic (mastery calculation, study plan generation, etc.)
5. **Prisma** translates to SQL queries against PostgreSQL
6. **AI provider** (if needed) calls OpenAI, Anthropic, or Gemini for content generation
7. **Response** returned as JSON to the client
8. **React Query** caches the response and updates the UI

---

## Authentication Architecture

```
User Login
    │
    ▼
NextAuth Credentials Provider
    │
    ├─ Lookup user in PostgreSQL
    ├─ Compare bcrypt hash
    ├─ (Optional) Check email verification
    │
    ▼
JWT Token Created
    │
    ├─ Contains: id, name, email, role, universityId
    │
    ▼
Session Available
    │
    ├─ Client: useSession() hook
    ├─ Server: requireAuth() in API routes
    └─ Middleware: role-based route protection
```

---

## AI Architecture

MasterAlp supports three AI providers through an abstraction layer:

```
src/lib/ai/provider.ts  ─── Factory ─┬── openai.ts    → OpenAI API
                                      ├── anthropic.ts → Anthropic API
                                      └── gemini.ts    → Google Gemini API
```

Used for: study plan generation, practice question creation, concept explanations, assessment auto-grading, course insights.

User preference for AI provider is stored per-user via `/api/user/ai-config`.

---

## Data Model Domains

The 100+ Prisma models group into these domains:

```
Users & Org          Course Structure       Assessments
├── User             ├── Course             ├── Assessment
├── University       ├── Topic              ├── Question
└── Enrollment       ├── Concept            ├── QuestionBank
                     ├── Chapter            ├── AssessmentPolicy
                     ├── ConceptPrereq      └── AssessmentAttempt
                     └── LearningObjective

Analytics            Study Plans            Materials
├── ConceptMastery   ├── StudyPlan          ├── Material
├── TopicMastery     ├── Mission            ├── MaterialChunk
├── CalibrationScore └── MissionItem        ├── MaterialFolder
├── TopicReadiness                          └── MaterialInsight
└── LearningEvent

Gamification         Interventions          Integrations
├── StudentXp        └── Intervention       ├── Integration
├── XpEvent                                 └── SyncJob
├── StudentBadge
├── GamificationStreak
├── BossRoundAttempt
└── QuestProgress
```

---

## Scheduled Jobs

| Job | Schedule | Endpoint | Purpose |
|-----|----------|----------|---------|
| Streak Reset | Daily 06:00 UTC | `/api/cron/streak-reset` | Reset broken study streaks |
| Assessment Close | Daily 00:00 UTC | `/api/cron/assessment-close` | Close expired assessments |
| Weekly Digest | Sunday 14:00 UTC | `/api/cron/weekly-digest` | Email weekly summary to users |

All cron endpoints are protected by a `CRON_SECRET` header.

---

## Deployment Options

**Vercel (recommended):** Serverless functions, edge middleware, automatic scaling. Requires external PostgreSQL (Supabase/Neon) and Supabase Storage.

**Docker:** `docker compose up` runs PostgreSQL + the app. Suitable for self-hosted deployments.

**Self-hosted:** Standard Node.js deployment with `npm run build && npm start`. Requires PostgreSQL instance.
