---
title: "MasterAlp — Developer Onboarding"
subtitle: "Tech stack, setup, and code map"
author: "MasterAlp Engineering"
---

# Welcome

You're joining a small team building MasterAlp, an AI-powered study
platform for university students. The codebase is a single Next.js
application backed by PostgreSQL, deployed to Google Cloud Run.

This doc has three parts:

1. **Tech stack** — what's in the box.
2. **Setup** — step by step, from "I just got the GitHub invite" to
   "I shipped my first PR."
3. **Code map** — where things live and how to navigate.

If a step doesn't work as written, that's a doc bug. Open a PR.
If you're stuck for more than 20 minutes, ping Karan.

---

# 1. Tech Stack

## Frontend

| Layer | Tech |
|---|---|
| Framework | **Next.js 16** (App Router, Turbopack dev server) |
| Language | **TypeScript** (strict mode) |
| UI | **React 19** |
| Styling | **Tailwind CSS 4** |
| Components | **Base UI** + **shadcn/ui** + **Radix** primitives |
| Animation | **Framer Motion** |
| State | **TanStack Query** (server state) + **Zustand** (client state) |
| Forms | **react-hook-form** + **Zod** |
| Tables | **TanStack Table** |
| Diagrams / graphs | **xyflow/react** + **Dagre** |
| Charts | **Recharts** |
| Icons | **lucide-react** |
| Theme | **next-themes** |

## Backend

| Layer | Tech |
|---|---|
| Runtime | **Node.js 20** |
| HTTP | Next.js API routes + Server Actions |
| Database | **PostgreSQL 17** (self-managed on a GCP VM in prod, Docker locally) |
| ORM | **Prisma 7** |
| Auth | **NextAuth v5** (credentials, JWT, bcrypt) |
| Validation | **Zod 4** (request bodies, env vars) |
| Cache / rate limit | **Redis** (ioredis) |
| Logging | Custom structured logger (`src/lib/logger.ts`) |
| Errors | **Sentry** (lazy-loaded, only when `SENTRY_DSN` is set) |

## Integrations & external services

| Service | Used for |
|---|---|
| **OpenAI / Anthropic / Gemini** | AI features. Provider-agnostic abstraction in `src/lib/ai/`. |
| **Google Cloud Storage** | Object storage in deployed envs. |
| **Resend** | Transactional email in deployed envs (console output locally). |
| **Stripe** | Payments. Currently test-mode in all envs. |
| **Canvas LMS** | OAuth, roster sync, grade passback. |
| **Sentry** | Error tracking. |

## File processing

`mammoth` (.docx), `pdf-parse` (PDFs), `pptxgenjs` (.pptx export),
`heic-convert` (iPhone screenshots).

## Testing

**Vitest** (unit) + **@testing-library/react** (components) +
**Playwright** (E2E in `e2e/`).

## Infrastructure

| Layer | Tech |
|---|---|
| Container | **Docker** — multi-stage build (runtime image + Prisma migrator image) |
| CI | **GitHub Actions** — lint / typecheck / test / build on every push and PR |
| Build / deploy | **Google Cloud Build** — single `cloudbuild.yaml` parameterized by `_ENV` |
| GitHub → GCP auth | **Workload Identity Federation** — keyless |
| Compute | **Google Cloud Run** — `atlas` (prod) and `atlas-staging` |
| Cron | **Google Cloud Scheduler** — hits `/api/cron/*` |
| Secrets | **Google Secret Manager** — `atlas-*` (prod), `atlas-staging-*` (staging) |
| DNS | **Google Cloud DNS** — manages `masteralp.com` and `staging.masteralp.com` |

---

# 2. Setup — step by step

Estimated time end to end: **45–90 minutes** if everything goes smoothly.

## Step 1 — Install prerequisites

| Tool | How to check | How to install (macOS) |
|---|---|---|
| Node 20 | `node --version` | `brew install nvm && nvm install 20` |
| Git | `git --version` | usually preinstalled; `brew install git` if not |
| Docker Desktop | `docker --version` | https://www.docker.com/products/docker-desktop/ |
| GitHub account | log into github.com | sign up at github.com |

After installing, **quit and re-open your terminal** so the new tools
are on your PATH.

## Step 2 — Get GitHub access

1. Tell Karan your GitHub username.
2. Accept the email invite to the `MasterAlp` org.
3. Enable 2FA at https://github.com/settings/security (the org requires it).
4. Save your 2FA recovery codes somewhere safe.

## Step 3 — Set up your SSH key (one-time)

```bash
ssh-keygen -t ed25519 -C "your-email@example.com"
# Press Enter at every prompt to accept defaults.

pbcopy < ~/.ssh/id_ed25519.pub
# Now paste at: https://github.com/settings/keys → New SSH key

ssh -T git@github.com
# Should print: Hi <username>! You've successfully authenticated...
```

## Step 4 — Clone the repo

```bash
mkdir -p ~/code
cd ~/code
git clone git@github.com:MasterAlp/MasterAlp.git
cd MasterAlp
```

## Step 5 — Install dependencies

```bash
npm install
```

Takes 2–5 minutes. The `postinstall` hook runs `prisma generate` to
build the typed database client.

## Step 6 — Set up your `.env`

```bash
cp .env.example .env
```

Open `.env` in your editor and replace its contents with this minimal
working configuration:

```
DATABASE_URL="postgresql://masteralp:masteralp_dev_password@localhost:5432/masteralp"
DIRECT_URL="postgresql://masteralp:masteralp_dev_password@localhost:5432/masteralp"
NEXTAUTH_SECRET="local-dev-secret-must-be-at-least-32-characters-long"
NEXTAUTH_URL="http://localhost:3000"
CRON_SECRET="local-dev-cron-secret-anything"
STORAGE_PROVIDER="local"
EMAIL_PROVIDER="console"
EMAIL_FROM="MasterAlp Local <noreply@localhost>"
LOG_LEVEL="debug"
NODE_ENV="development"
SYLLABUS_FEATURE="on"
SYLLABUS_UI_MODE="v2"
SYLLABUS_COUPLING_MODE="soft"
REQUIRE_EMAIL_VERIFICATION="false"
```

That's all you need locally. Stripe / OpenAI / Supabase / Canvas keys
are not required for local dev.

## Step 7 — Start local Postgres + Redis

Make sure Docker Desktop is running (whale icon in your menu bar).

```bash
docker compose up -d db redis
docker compose ps   # both should say "healthy"
```

## Step 8 — Initialize the database

```bash
npx prisma db push
npm run db:seed
```

> **Don't run `prisma migrate deploy` locally.** The migration files
> have a known ordering issue on a fresh database. `db push` syncs
> the schema directly from `prisma/schema.prisma` and works perfectly.

## Step 9 — Run the dev server

```bash
npm run dev
```

Open http://localhost:3000.

## Step 10 — Log in with a demo account

| Role | Email | Password |
|---|---|---|
| Admin | `admin@demo.edu` | `admin123` |
| Professor | `prof@demo.edu` | `prof123` |
| Student | `student@demo.edu` | `student123` |

These passwords only work locally.

---

## How you ship a change (your first PR)

### Branching model

```
   feature branches → dev (auto-deploys to staging.masteralp.com)
                       ↓ (Karan promotes after QA)
                      main (auto-deploys to masteralp.com — production)
```

You always work off `dev`. Karan handles `dev` → `main` promotion.

### Workflow

```bash
# 1. Get the latest dev
git checkout dev
git pull origin dev

# 2. Branch off dev
git checkout -b feature/your-thing

# 3. Make changes, commit
git add path/to/file.ts
git commit -m "feat(scope): short description"

# 4. Run the same checks CI will run
npm run lint
npx tsc --noEmit
npm test
npm run build

# 5. Push your branch
git push -u origin feature/your-thing

# 6. Open a PR (in your browser)
# Visit https://github.com/MasterAlp/MasterAlp
# Click "Compare & pull request"
# IMPORTANT: base branch must be "dev", not "main"
# Fill in the PR template, click "Create pull request"
```

### What happens automatically

- **CI runs** (lint / typecheck / test / build). Each takes 1–3 min.
- **Karan is auto-requested for review** (CODEOWNERS routes everything to him).
- You **can't merge** until CI is green AND Karan approves.
- After merge, Cloud Build builds + deploys to staging within ~10 min.

### Branch naming

| Type | Pattern |
|---|---|
| Feature | `feature/<short-name>` |
| Bug fix | `fix/<short-name>` |
| Refactor | `refactor/<short-name>` |
| Docs | `docs/<short-name>` |

Lowercase, hyphens.

### Commit messages

Format: `<type>(<scope>): <short summary>`

Types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci`.

Examples:
- `feat(courses): add bulk import from CSV`
- `fix(auth): handle missing email on Google OAuth`
- `chore(deps): bump prisma to 7.6`

---

## Common commands

| Command | What it does |
|---|---|
| `npm run dev` | Start dev server (hot reload). |
| `npm run lint` | Run ESLint. |
| `npm test` | Run unit tests. |
| `npm run build` | Production build. |
| `npx prisma db push` | Sync local DB to `schema.prisma`. |
| `npm run db:seed` | Re-seed demo data. |
| `npm run db:studio` | Open the Prisma DB GUI on `localhost:5555`. |
| `docker compose up -d db redis` | Start local Postgres + Redis. |
| `docker compose down` | Stop containers (data preserved). |
| `docker compose down --volumes` | Stop AND wipe local DB. |

---

## If something breaks

| Symptom | Fix |
|---|---|
| "Cannot connect to database" | Postgres container isn't running. `docker compose up -d db`. |
| "Port 5432 already in use" | Another Postgres on your machine. Stop it (`brew services stop postgresql`) or change the port in `docker-compose.yml`. |
| "Port 3000 already in use" | `lsof -i :3000` then `kill -9 <PID>`, or run `PORT=3001 npm run dev`. |
| "Prisma Client out of sync" | `npx prisma generate`. |
| Weird local DB state | `docker compose down --volumes && docker compose up -d db redis && npx prisma db push && npm run db:seed`. |
| `.env` changes not picked up | Quit dev server (Ctrl-C), run `npm run dev` again. |
| Build error you don't understand | Scroll up in the output — the real error is usually 30–80 lines above the bottom. |

If you're stuck, ping Karan with: what you tried, what happened (paste
the error verbatim), and whether you've checked this doc.

---

# 3. Code map — how to navigate

## Top-level layout

```
MasterAlp/
├── .github/             GitHub Actions, CODEOWNERS, PR template
├── docs/                Engineering docs (this file lives here)
├── prisma/              Database schema + migrations + seed
├── public/              Static assets
├── scripts/             Build / deploy / one-off scripts
├── src/                 The application code
├── e2e/                 Playwright end-to-end tests
├── .env.example         Template for your local .env
├── docker-compose.yml   Local Postgres + Redis containers
├── Dockerfile           Production container image
├── cloudbuild.yaml      CI/CD pipeline definition
└── package.json         Dependencies + npm scripts
```

## `src/` — the application

```
src/
├── app/                Next.js App Router (folder = URL path)
│   ├── (marketing)/    Public pages (landing, login, signup)
│   ├── student/        /student/* pages
│   ├── professor/      /professor/* pages
│   ├── admin/          /admin/* pages
│   ├── api/            /api/* HTTP endpoints
│   │   ├── auth/       Login, logout, password reset
│   │   ├── courses/    Course CRUD
│   │   ├── cron/       Cloud Scheduler endpoints
│   │   └── health/     Health check
│   ├── layout.tsx      Root layout
│   └── page.tsx        Landing page
│
├── components/         React components
│   ├── ui/             Generic primitives (Button, Card, Dialog) — shadcn
│   ├── features/       Feature-scoped components
│   │   ├── assessments/
│   │   ├── courses/
│   │   ├── session/    The "study session" flow
│   │   └── study-plan/
│   ├── layout/         Headers, sidebars, page shells
│   └── providers/      React context providers
│
├── lib/                Server-side utilities
│   ├── db.ts           Prisma client
│   ├── auth.ts         NextAuth setup
│   ├── auth-paid.ts    Paywall enforcement
│   ├── api-utils.ts    HTTP response helpers
│   ├── env.ts          Type-safe env-var parsing (Zod)
│   ├── logger.ts       Structured logger
│   ├── storage.ts      Storage abstraction (local / GCS / Supabase)
│   ├── email/          Email sending
│   ├── ai/             AI provider clients
│   └── services/       Business logic by domain
│
├── generated/          Generated Prisma client — DO NOT EDIT BY HAND
└── __tests__/          Unit tests (Vitest)
```

## `prisma/`

```
prisma/
├── schema.prisma      Data model — your source of truth
├── migrations/        Historical migrations — don't run locally
└── seed.ts            Demo data
```

## `scripts/`

```
scripts/
├── deploy-cloud-run.sh         Manual deploy (rarely needed)
├── setup-cloud-scheduler.sh    Cron job setup (Karan only)
├── migrate.sh                  Prisma migrate wrapper
├── build-onboarding-pdf.sh     Regenerates this PDF
└── seed-*.ts                   Various seeding scripts
```

## How to find things

| What you want | Where to look |
|---|---|
| A page at `/student/foo` | `src/app/student/foo/page.tsx` |
| An API at `POST /api/bar/baz` | `src/app/api/bar/baz/route.ts` (the `POST` export) |
| A reusable button-ish component | `src/components/ui/` |
| A feature-specific UI piece | `src/components/features/<domain>/` |
| Database access | `src/lib/db.ts` (the Prisma client) |
| Auth checks (current user, role gates) | `src/lib/auth.ts`, `src/lib/auth-paid.ts` |
| Where a model is defined | `prisma/schema.prisma` |
| Business logic for a domain | `src/lib/services/<domain>.ts` |
| Email templates / sending | `src/lib/email/` |
| AI prompts / model calls | `src/lib/ai/` |
| Storage (file uploads, etc.) | `src/lib/storage.ts` |
| The CI/CD pipeline | `cloudbuild.yaml`, `.github/workflows/` |
| Production runbook (deploys, rollback) | `PRODUCTION.md` |
| Architecture deep dive | `docs/architecture.md` |
| Code map (more detail than this) | `docs/code-map.md` |

## Conventions to know

- **No `any`** in TypeScript (linter blocks). Use `unknown` and narrow.
- **No `let`** when you can use `const` (linter blocks).
- **Server-only code** lives in `src/lib/` and is async.
- **Client components** start with `"use client"` at the top.
- **PascalCase** for component files: `StreakBadge.tsx` exports `StreakBadge`.
- **camelCase** for hooks: `useSession.ts`.
- **Tests** colocated next to code or in `src/__tests__/`, suffix `.test.ts(x)`.

## Things to know about this codebase

- **Migration chain is broken on a fresh DB.** Use `prisma db push`
  locally, never `prisma migrate deploy`. Production runs migrations
  in their historical order on a DB that already has the right shape.
- **Stripe is in test mode** in all envs. Use test cards from
  https://docs.stripe.com/testing#cards.
- **`.vercel/` and `vercel.json` are vestigial** — Vercel is being
  retired. Production runs on Cloud Run only. Don't add anything to them.
- **Next.js docs**: this codebase uses Next.js 16 with breaking changes
  vs. older versions. Prefer the docs in `node_modules/next/dist/docs/`
  over Stack Overflow.

---

*That's it. If you got the dev server running and shipped a PR, you're
onboarded. The rest you'll pick up by reading code.*
