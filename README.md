# MasterAlp — Adaptive Learning Platform

An adaptive learning engine for higher education. MasterAlp turns assessments and uploaded course materials into a living knowledge graph that powers every recommendation, every practice question, and every study plan.

**What makes MasterAlp different:**
- **Confidence-aware grading** — every answer carries a confidence rating; MasterAlp separates "overconfident and wrong" (a misconception) from "underconfident and right" (knowledge that needs trust)
- **Misconception taxonomy** — wrong answers are auto-classified as conceptual / procedural / computational / careless / prerequisite gaps; the next practice question targets the actual mistake type
- **Materials become a knowledge graph** — uploaded PDFs, slides, and notes are parsed into structured topics, concepts, and learning objectives, then wired into the course curriculum with link provenance and confidence scoring
- **Adaptive plans** — study plans regenerate after every assessment, mission, and mastery shift; recency decay down-weights stale recommendations; calibration drift triggers personalized recalibration drills

## Tech Stack

- **Framework**: Next.js 16 (App Router, React 19, Turbopack)
- **Language**: TypeScript (strict mode)
- **Database**: PostgreSQL via Prisma 7 ORM
- **Auth**: NextAuth v5 (credentials provider, JWT sessions)
- **UI**: Tailwind CSS 4, Base UI, shadcn components, Framer Motion
- **State**: React Query, Zustand
- **AI**: OpenAI (abstracted provider layer with fallback)
- **Charts**: Recharts
- **Validation**: Zod v4

## Features

### For Students
- Confidence-based assessments (correct/incorrect + high/low confidence signals)
- Adaptive mastery modeling per concept with diagnostic profiles
- AI-generated personalized study plans with missions and items
- Practice question generation powered by AI
- AI concept explanations
- Streak tracking and gamification (milestones, leaderboard)
- Retake request workflow
- Course join codes for self-enrollment
- Personal data export (GDPR compliance)
- Dark mode

### For Professors
- Course management with materials, chapters, topics, and concepts
- Multi-step assessment creation wizard with question bank
- Question import (JSON/CSV), inline editing, reordering
- Per-student and per-concept mastery analytics
- Confidence signal analytics (misconception detection)
- AI-powered course summaries
- Intervention system (individual + bulk messaging)
- Student comparison view
- Grade export and analytics reports (CSV)
- Performance trend charts
- Keyboard navigation shortcuts (G+1, G+2, etc.)

### For Admins
- Aggregate metrics dashboard
- User management with role editing
- Audit log viewer with pagination
- Integration management
- System health monitoring

### Infrastructure
- Dark mode with system preference detection
- Mobile-responsive sidebars with hamburger menu
- Global command palette (Cmd+K)
- In-app notification bell
- Breadcrumb navigation
- Skip-to-content and ARIA landmarks
- Security headers (CSP, HSTS, X-Frame-Options)
- API rate limiting
- Zod input validation
- Structured JSON logging (production)
- Health check endpoint (`/api/health`)
- SEO (robots.txt, sitemap.xml, OpenGraph metadata)
- **Canvas LMS integration** — OAuth2 connect, roster sync, grade passback (see [PRODUCTION.md](PRODUCTION.md#canvas-lms-integration))

## Getting Started

### Prerequisites

- Node.js 20+
- npm
- PostgreSQL database (local, Supabase, or Neon)

### Setup

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env
# Edit .env with your database URL and secrets

# Generate Prisma client
npx prisma generate

# Apply schema to your database
npx prisma db push

# Seed the database with demo data
npm run db:seed

# Start the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Docker (Local Development)

```bash
# Start PostgreSQL + app
docker compose up

# Or just PostgreSQL for local development
docker compose up db
```

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | PostgreSQL connection string (pooled) |
| `DIRECT_URL` | No | Direct PostgreSQL connection (for migrations) |
| `NEXTAUTH_SECRET` | Yes | JWT signing secret (min 16 chars) |
| `NEXTAUTH_URL` | No | Base URL (auto-detected on Vercel) |
| `OPENAI_API_KEY` | No | OpenAI API key for AI features |
| `LOG_LEVEL` | No | Minimum log level: debug, info, warn, error (default: info) |

## Demo Accounts

| Role | Email | Password |
|-----------|-------------------------------|---------------|
| Admin | admin@demo.edu | admin123 |
| Professor | prof@demo.edu | prof123 |
| Student | student1@demo.edu – student5@demo.edu | student123 |

## Scripts

| Command | Description |
|---------------------|----------------------------------------------|
| `npm run dev` | Start dev server with Turbopack |
| `npm run build` | Production build |
| `npm start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm run db:seed` | Seed database with demo data |
| `npm run db:migrate` | Create and apply migration (dev) |
| `npm run db:deploy` | Apply pending migrations (production) |
| `npm run db:status` | Show migration status |
| `npm run db:reset` | Reset database and re-seed |
| `npm run db:studio` | Open Prisma Studio (database browser) |

## Project Structure

```
src/
├── app/                    # Next.js App Router pages
│   ├── (auth)/             # Login, register
│   ├── admin/              # Admin dashboard, users, audit log
│   ├── api/                # API route handlers
│   ├── onboarding/         # Student onboarding flow
│   ├── professor/          # Professor dashboard, courses, analytics
│   └── student/            # Student dashboard, study plans, progress
├── components/
│   ├── features/           # Domain-specific components
│   │   ├── analytics/      # Charts, trends, misconception alerts
│   │   ├── assessments/    # Question cards, import, quick stats
│   │   ├── confidence/     # Confidence input, signals
│   │   ├── courses/        # Course actions, cards
│   │   ├── integrations/   # Integration dialogs
│   │   ├── interventions/  # Create, resolve, bulk intervention
│   │   ├── mastery/        # Mastery cards, heatmap
│   │   ├── questions/      # Question bank filters
│   │   └── study-plan/     # Missions, streaks, practice, explain
│   ├── layout/             # Sidebars, nav, breadcrumbs, pagination
│   └── ui/                 # shadcn/ui base components
├── lib/
│   ├── ai/                 # AI provider abstraction
│   ├── services/           # Domain services (mastery, streaks, etc.)
│   ├── api-utils.ts        # API response helpers, auth, validation
│   ├── db.ts               # Prisma client singleton
│   ├── env.ts              # Environment variable validation
│   ├── logger.ts           # Structured logging
│   ├── rate-limit.ts       # In-memory rate limiter
│   └── validations.ts      # Zod schemas
├── generated/prisma/       # Generated Prisma client
prisma/
├── schema.prisma           # Database schema
└── seed.ts                 # Seed script
scripts/
└── migrate.sh              # Database migration helper
```

## Deploy to Vercel

### 1. Database (Supabase/Neon)

Create a project and get the Prisma connection strings:

- **Pooled** → `DATABASE_URL` (port `6543`, includes `pgbouncer=true`)
- **Direct** → `DIRECT_URL` (port `5432`, for migrations)

Encode special characters in the password (e.g. `*` → `%2A`).

Push schema and seed once:
```bash
npx prisma db push
npm run db:seed
```

### 2. Vercel Project

1. Import from GitHub at [vercel.com/new](https://vercel.com/new)
2. Set environment variables:

| Name | Value |
|------|--------|
| `DATABASE_URL` | Pooled Postgres URL |
| `DIRECT_URL` | Direct Postgres URL |
| `NEXTAUTH_SECRET` | `openssl rand -base64 32` |
| `NEXTAUTH_URL` | `https://YOUR-PROJECT.vercel.app` |
| `AUTH_TRUST_HOST` | `true` |
| `OPENAI_API_KEY` | Optional — enables AI features |

3. Deploy. Confirm `NEXTAUTH_URL` matches the live URL.

### Docker Production

```bash
docker build -t masteralp .
docker run -p 3000:3000 \
  -e DATABASE_URL="..." \
  -e NEXTAUTH_SECRET="..." \
  masteralp
```

## API Endpoints

Key API routes:

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | Health check with DB connectivity |
| POST | `/api/study-plans/generate` | Generate AI study plan |
| POST | `/api/practice` | Generate practice questions |
| POST | `/api/explain` | AI concept explanation |
| GET | `/api/student/export` | GDPR data export |
| GET | `/api/search` | Global search |
| POST | `/api/courses/[id]/interventions/bulk` | Bulk interventions |
| GET | `/api/courses/[id]/reports` | Analytics reports |

## Documentation

MasterAlp includes auto-generated project documentation in the `/docs/` folder:

| File | Contents |
|------|----------|
| `docs/project-overview.md` | What the project does, features, folder map, API routes, models, roles |
| `docs/code-map.md` | Full listing of every page, API route, service, and component folder |
| `docs/user-flows.md` | End-to-end flows for Professor, Student, and Admin roles |
| `docs/architecture.md` | Tech stack, system diagram, auth flow, data model domains |

### Regenerate docs

```bash
npm run docs            # one-shot: scans the codebase and rewrites /docs/
npm run docs:watch      # watch mode: re-generates on file changes in src/ and prisma/
```

The generator script lives at `scripts/generate-docs.mjs`. It scans pages, API routes, Prisma models, services, and components, then writes `project-overview.md` and `code-map.md` with live counts. `user-flows.md` and `architecture.md` are hand-written with auto-updated timestamps.

### What files are generated automatically

- `docs/project-overview.md` — fully regenerated (dynamic stats + static prose)
- `docs/code-map.md` — fully regenerated (tables of pages, routes, services)
- `docs/user-flows.md` — timestamp only (content is hand-maintained)
- `docs/architecture.md` — timestamp only (content is hand-maintained)

## License

Private — All rights reserved.
