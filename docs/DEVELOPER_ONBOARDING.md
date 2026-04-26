---
title: "MasterAlp — Developer Onboarding"
subtitle: "Everything you need to ship your first pull request"
author: "MasterAlp Engineering"
---

# Welcome

Hi, and welcome to MasterAlp. You're joining a small team building an
AI-powered study platform for university students. The codebase is a
single Next.js application backed by PostgreSQL, deployed to Google
Cloud Run.

This document is the **only thing you need to read** before writing your
first line of code. Read it end to end. Then come back and use it as a
reference whenever you forget the right command for something.

If at any point you find a step that doesn't work the way this document
describes, **that's a bug in the document, not in you.** Open a PR to
fix it (the section "Day-to-day workflow" later explains how) — improving
this doc is itself good first-PR territory.

---

## What you'll have when you're done

After working through this guide you will:

1. Have the codebase running on your laptop at `http://localhost:3000`.
2. Have a local Postgres database with seeded demo data.
3. Be logged in as a demo user and able to click through the app.
4. Know how to make a change, run tests, and open a pull request.
5. Understand what happens automatically after your PR merges.

Estimated time, end to end, if everything goes smoothly: **45–90 minutes.**

If something blocks you, ping Karan. Don't spin your wheels for more than
20 minutes on any single step.

---

# The tech stack you're about to use

A snapshot of what's in the codebase so you know what to look up while
you read. Versions are accurate as of the date on the cover page; check
`package.json` for the current pin if it matters.

## Frontend

| Layer | Tech | Notes |
|---|---|---|
| Framework | **Next.js 16** (App Router, Turbopack dev server) | Folder structure under `src/app/` maps to URL paths. Server components are the default; opt into client components with `"use client"`. |
| Language | **TypeScript** (strict mode) | No `any` allowed (linter blocks). |
| UI library | **React 19** | Hooks throughout. Server actions for mutations. |
| Styling | **Tailwind CSS 4** | Utility-first. No CSS-in-JS. |
| Component primitives | **Base UI** + **shadcn/ui** + **Radix UI** | Accessible primitives the team builds on top of. Lives in `src/components/ui/`. |
| Animation | **Framer Motion** | Used in transitions, page motion, micro-interactions. |
| State management | **React Query** (TanStack Query) + **Zustand** | React Query for server state; Zustand for the small amount of client-only state. |
| Forms | **react-hook-form** + **Zod** resolvers | Form state + schema validation. |
| Tables | **TanStack Table** | Headless table primitives. |
| Diagrams | **xyflow/react** + **Dagre** | Knowledge-graph and flow visualizations. |
| Charts | **Recharts** | Used in analytics dashboards. |
| Icons | **lucide-react** | Single icon set across the app. |
| Theme switching | **next-themes** | Light / dark / system. |

## Backend

| Layer | Tech | Notes |
|---|---|---|
| Runtime | **Node.js 20** | Pinned in `.node-version`. Cloud Run runs the same. |
| HTTP | **Next.js API routes + Server Actions** | No separate backend service. Routes live in `src/app/api/*/route.ts`. |
| Database | **PostgreSQL 17** | Hosted on a self-managed Compute Engine VM in GCP (private IP, accessed via VPC connector). Local dev uses Postgres 16 in Docker — same wire protocol. |
| ORM | **Prisma 7** | Schema in `prisma/schema.prisma`, generated client in `src/generated/prisma/`. |
| Auth | **NextAuth v5** (credentials provider, JWT sessions) | `src/lib/auth.ts`. Bcrypt for password hashing. |
| Validation | **Zod 4** | All request bodies and env vars are zod-parsed. |
| Cache / rate limiting | **Redis** (ioredis) | Used in production via Memorystore; local dev runs Redis in Docker but the app falls back to in-memory if absent. |
| Logger | Custom structured logger (`src/lib/logger.ts`) | JSON output in production, pretty in dev. |
| Error tracking | **Sentry** (lazy-loaded) | Only initialized when `SENTRY_DSN` is set. |

## AI providers

The `src/lib/ai/` directory abstracts over multiple providers — you pick
one in code, the layer handles the API call.

| Provider | SDK | Used for |
|---|---|---|
| **OpenAI** | `openai` | Default text + reasoning model. |
| **Anthropic Claude** | `@anthropic-ai/sdk` | Used selectively for long-context tasks. |
| **Google Gemini** | `@google/generative-ai` | Available as fallback. |

## Storage

| Provider | Used by | Notes |
|---|---|---|
| Local filesystem | dev only | When `STORAGE_PROVIDER=local`. |
| **Google Cloud Storage** | staging + future prod | Bucket per env (`masteralp-materials-<env>`). |
| **Supabase Storage** | current prod (legacy) | Being retired in Phase 3 of the GCP migration. |

The abstraction lives in `src/lib/storage.ts` — you call `storage.save(...)` and the right backend gets used.

## Email

| Provider | When |
|---|---|
| `console` | Local dev — emails print to your terminal. |
| **Resend** | All deployed envs. |
| **SendGrid** | Available as fallback. |

## Payments

| Provider | Notes |
|---|---|
| **Stripe** (`stripe` SDK) | Currently in **test mode** in all envs. Test card numbers from https://docs.stripe.com/testing#cards. |

## Integrations

| Integration | Notes |
|---|---|
| **Canvas LMS** | OAuth2, roster sync, grade passback. Optional per professor. |
| **GitHub App** (`@octokit/rest`) | Powers the experimental "auto-PR" bug-triage flow. |

## File processing

| Library | Used for |
|---|---|
| **mammoth** | `.docx` parsing (syllabus uploads). |
| **pdf-parse** | PDF text extraction (course materials). |
| **pptxgenjs** | Generating teaching-pack `.pptx` exports. |
| **heic-convert** | iPhone screenshot uploads. |

## Testing

| Tool | Used for |
|---|---|
| **Vitest** | Unit tests. Runs in CI. |
| **@testing-library/react** | Component testing. |
| **Playwright** | End-to-end browser tests in `e2e/`. |

## Build & infrastructure

| Tool | Notes |
|---|---|
| **Docker** | Multi-stage Dockerfile produces both the runtime image and a separate migrator image (Prisma CLI) used by Cloud Run Jobs. |
| **GitHub Actions** | CI: lint / typecheck / test / build on every push and PR. Deploy: triggers Cloud Build after CI passes. |
| **Google Cloud Build** | Builds + pushes both images, runs the migrator Job, deploys the Cloud Run service, health-checks. Single `cloudbuild.yaml` parameterized by `_ENV`. |
| **Workload Identity Federation** | Keyless GitHub → GCP auth. No service-account JSON keys live in GitHub Secrets. |
| **Google Cloud Run** | Two services: `atlas` (prod) and `atlas-staging`. Both auto-scale from 0–N. |
| **Google Cloud Scheduler** | Cron jobs hitting `/api/cron/*` endpoints (streak reset, assessment close, weekly digest). |
| **Google Secret Manager** | All secrets, prefixed `atlas-*` (prod) or `atlas-staging-*` (staging). |
| **Google Cloud DNS** | Manages `masteralp.com` and `staging.masteralp.com`. |

## What you DON'T need to install on your laptop

You'll see these mentioned in code or config, but they're for the
deployed envs only — don't waste time setting them up locally:

- The Google Cloud SDK (`gcloud`)
- LaTeX / pandoc / weasyprint (only needed for regenerating this PDF)
- Cloud Build / Cloud Run CLI tooling
- Direct Postgres install (you use Docker)
- Sentry / monitoring agents

---

# Before you start: prerequisites

You need these installed on your machine before anything else. **Don't
skip ahead** — getting these right up front saves 30 minutes of debugging
later.

## What you need

| Tool | Version | What it's for |
|---|---|---|
| **macOS or Linux** (or WSL on Windows) | recent | The codebase is developed on macOS; Linux works fine. Pure Windows is not supported. |
| **Node.js** | 20.x | Runs the web server, the build, and the tests. |
| **npm** | comes with Node | Installs JavaScript packages. |
| **Git** | 2.x | Version control. |
| **Docker Desktop** | recent | Runs your local PostgreSQL database in a container. |
| **A code editor** | VS Code recommended | Anything works; VS Code has the best TypeScript integration out of the box. |
| **A GitHub account** | personal | To push code and open pull requests. |

## How to check if you already have them

Open your terminal and run each command. If any of them say "command not
found" or report a wrong version, install or upgrade that tool before
moving on.

```bash
node --version       # should print v20.x.x
npm --version        # any recent version is fine
git --version        # should print 2.x.x or higher
docker --version     # should print Docker version 20+ or 24+
```

## How to install missing tools

**On macOS, the easy way is via Homebrew** (https://brew.sh). If you
don't have brew, run the install command at the top of that page first.
Then:

```bash
# Node.js (managed via nvm so you can switch versions later)
brew install nvm
mkdir -p ~/.nvm
echo 'export NVM_DIR="$HOME/.nvm"' >> ~/.zshrc
echo '[ -s "/opt/homebrew/opt/nvm/nvm.sh" ] && source "/opt/homebrew/opt/nvm/nvm.sh"' >> ~/.zshrc
source ~/.zshrc
nvm install 20
nvm use 20

# Git is usually preinstalled; if not:
brew install git

# Docker Desktop — install from the GUI link (it's a .dmg):
# https://www.docker.com/products/docker-desktop/

# VS Code (optional but recommended):
brew install --cask visual-studio-code
```

**On Linux**, use your distribution's package manager (`apt`, `dnf`, etc.)
or the official installers.

After installing, **quit and re-open your terminal** so the new tools are
on your PATH, then re-run the version checks above.

---

# Get access

Before you can clone the repo, you need to be added to the GitHub
organization that owns it.

## Step 1: tell Karan your GitHub username

Send him a message with your GitHub username (the part that comes after
`github.com/` in your profile URL). He needs this to send you an
invitation. There is a $4/month per-seat cost on GitHub Team — that's on
the company, not you.

## Step 2: accept the invite

You'll get an email from GitHub titled something like *"@karanvazirani5
has invited you to join the MasterAlp organization."* Click the link in
the email. You'll be taken to a GitHub page asking you to confirm; click
**Accept invitation**.

If the email landed in spam, you can also accept the invite by visiting
https://github.com/MasterAlp directly while logged in — there will be a
banner at the top.

## Step 3: turn on two-factor authentication (required by the org)

The MasterAlp org requires every member to have 2FA enabled. If you
don't already have it on:

1. Go to https://github.com/settings/security
2. Scroll to **Two-factor authentication**.
3. Click **Enable two-factor authentication**.
4. Use either an authenticator app (Authy, 1Password, Google Authenticator)
   or a security key. Authenticator apps are easier to set up.
5. **Save your recovery codes somewhere safe** — if you lose access to
   your 2FA device and don't have the codes, you're locked out.

Once 2FA is enabled and you've accepted the invite, visit
https://github.com/MasterAlp/MasterAlp — you should see the repo (it's
private to the org, so you wouldn't see it without access).

## Step 4: set up SSH for git (one-time)

You'll be doing `git clone`, `git push`, etc. Set up an SSH key once so
you're not typing your password every time:

```bash
# Generate a key (press Enter at every prompt to accept defaults)
ssh-keygen -t ed25519 -C "your-email@example.com"

# Copy the public key to your clipboard (macOS):
pbcopy < ~/.ssh/id_ed25519.pub

# On Linux, install xclip and use:
# xclip -selection clipboard < ~/.ssh/id_ed25519.pub
```

Then in your browser:

1. Go to https://github.com/settings/keys
2. Click **New SSH key**.
3. Title: `your-laptop-name` (anything memorable).
4. Paste your public key (it's already on your clipboard) into the **Key**
   field.
5. Click **Add SSH key**.

Test it:

```bash
ssh -T git@github.com
# Should print: Hi <your-username>! You've successfully authenticated...
```

If you get a warning about authenticity of host the first time, type
`yes`.

---

# Clone the repo

Pick a directory where you keep code — usually `~/code/` or `~/projects/`.
If you don't have one, make one:

```bash
mkdir -p ~/code
cd ~/code
```

Now clone:

```bash
git clone git@github.com:MasterAlp/MasterAlp.git
cd MasterAlp
```

You should see something like:

```
Cloning into 'MasterAlp'...
remote: Enumerating objects: ...
Receiving objects: 100% (...)
Resolving deltas: 100% (...)
```

If you get a "Permission denied (publickey)" error, the SSH key step
above didn't work — go back and double-check it.

## What's in here?

Quick tour. You'll learn details later; this is just so the directory
listing isn't intimidating.

```
MasterAlp/
├── .github/             # GitHub Actions workflows + CODEOWNERS + PR template
├── docs/                # Engineering docs (this file lives here)
├── prisma/              # Database schema + migrations + seed script
├── public/              # Static assets served by Next.js
├── scripts/             # Build / deploy / one-off operational scripts
├── src/                 # The application code
│   ├── app/             #   Next.js App Router pages + API routes
│   ├── components/      #   React components
│   ├── lib/             #   Server-side utilities (auth, db, email, AI)
│   ├── generated/       #   Generated Prisma client (don't edit by hand)
│   └── __tests__/       #   Unit tests (Vitest)
├── e2e/                 # End-to-end browser tests (Playwright)
├── .env.example         # Template for your local environment variables
├── docker-compose.yml   # Local PostgreSQL + Redis containers
├── Dockerfile           # Production container image
├── package.json         # JavaScript dependencies + npm scripts
└── tsconfig.json        # TypeScript configuration
```

---

# Install dependencies

From the repo root:

```bash
npm install
```

This will:

1. Read `package.json` and download every package it lists into a
   `node_modules/` directory.
2. Run a `postinstall` hook that calls `prisma generate` to build the
   typed database client into `src/generated/prisma/`.

Expect this to take **2–5 minutes** the first time. Subsequent installs
are much faster.

You'll see a security audit summary at the end. As of writing there are
known low-severity warnings; that's expected and not your problem to fix.

If you see a hard **error** (not a warning), copy the message and ping
Karan.

---

# Set up your local environment

The app reads its configuration from a file called `.env` (note the
leading dot — it's hidden in most file browsers). This file is **not**
checked into git, because it would contain secrets.

## Copy the template

```bash
cp .env.example .env
```

## Fill it in

Open `.env` in your editor. You'll see a long list of variables, each
with a comment explaining what it's for. **For local development, you
only need to set a small subset.** Most can be left blank or at their
default value.

Here's what to set for a working local dev environment. Paste this at the
top of your `.env` (or replace the matching lines):

```
# ── Database (matches docker-compose.yml) ────────────────────────────
DATABASE_URL="postgresql://masteralp:masteralp_dev_password@localhost:5432/masteralp"
DIRECT_URL="postgresql://masteralp:masteralp_dev_password@localhost:5432/masteralp"

# ── Auth ─────────────────────────────────────────────────────────────
NEXTAUTH_SECRET="local-dev-secret-must-be-at-least-32-characters-long"
NEXTAUTH_URL="http://localhost:3000"

# ── Cron auth (any random string, irrelevant locally) ────────────────
CRON_SECRET="local-dev-cron-secret-anything"

# ── Storage (no cloud needed locally) ────────────────────────────────
STORAGE_PROVIDER="local"

# ── Email (prints to your terminal instead of sending) ───────────────
EMAIL_PROVIDER="console"
EMAIL_FROM="MasterAlp Local <noreply@localhost>"

# ── Logging ──────────────────────────────────────────────────────────
LOG_LEVEL="debug"
NODE_ENV="development"

# ── Feature flags (match production defaults) ────────────────────────
SYLLABUS_FEATURE="on"
SYLLABUS_UI_MODE="v2"
SYLLABUS_COUPLING_MODE="soft"
REQUIRE_EMAIL_VERIFICATION="false"
```

**What you do NOT need locally** (just leave them blank or unset):

- `STRIPE_*` keys — payments only run against the deployed envs.
- `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` — AI
  features will be disabled in your local dev. Karan can give you a
  shared dev key if you're working on AI features specifically.
- `SUPABASE_*` — production-only.
- `RESEND_API_KEY` / `SENDGRID_API_KEY` — email goes to the console
  with `EMAIL_PROVIDER=console`.
- `CANVAS_*` — Canvas LMS integration, only needed for that feature.
- `REDIS_URL` — distributed rate limiting, optional locally.

See **Appendix A** at the end of this doc for the full env-var reference.

---

# Start the local database

The codebase needs PostgreSQL. Rather than installing it on your
laptop, we run it in a Docker container so cleanup is one command.

**Make sure Docker Desktop is running** (you should see a whale icon in
your menu bar / system tray; if not, open Docker Desktop from your
Applications folder and wait for it to say "Docker Desktop is running").

Then, from the repo root:

```bash
docker compose up -d db redis
```

Breakdown:

- `docker compose up` — start the services defined in
  `docker-compose.yml`.
- `-d` — "detached mode" (run in the background, return your terminal to
  you).
- `db redis` — only start these two services (we don't need the `app`
  service from the file; we'll run the dev server directly with `npm run
  dev` instead).

Verify it's running:

```bash
docker compose ps
```

You should see `db` and `redis` both marked `healthy`. If `db` says
`starting`, give it 5 seconds and check again.

To stop them later (e.g. when you're done for the day):

```bash
docker compose down            # Stop containers but keep your data.
docker compose down --volumes  # Stop AND wipe the database. You'll lose seeded data.
```

## Troubleshooting

- **"Cannot connect to the Docker daemon"** — Docker Desktop isn't
  running. Start it.
- **"port 5432 is already allocated"** — Something else on your
  laptop is already using Postgres's port. Either stop the other
  Postgres (`brew services stop postgresql`) or change the port in
  `docker-compose.yml` and `.env` to e.g. `5433`.

---

# Initialize the database

Your container is running but the database is empty. Two commands fill
it.

## Push the schema

```bash
npx prisma db push
```

This reads `prisma/schema.prisma` and creates all the tables. You'll see
output ending in `Your database is now in sync with your Prisma schema`.

> **Why `db push` and not `migrate deploy`?** The migration files in
> `prisma/migrations/` have known drift on a fresh database — one of
> them references a `materials` table that another later renamed to
> `course_materials`. Production runs them in their historical order and
> ends up correct, but applying from scratch fails partway through.
> `prisma db push` skips the migration history entirely and just makes
> the database structure match `schema.prisma`. This is the right call
> for local development.
>
> **Do not run `prisma migrate deploy` locally.** It will error.

## Seed demo data

```bash
npm run db:seed
```

This creates a small set of demo users, courses, and assessments so the
app has something to show you when you log in. Expect a few hundred lines
of output ending with a count of created records.

---

# Run the dev server

```bash
npm run dev
```

You'll see something like:

```
▲ Next.js 16.x
- Local:        http://localhost:3000
- Network:      http://0.0.0.0:3000
✓ Ready in 1.5s
```

Open your browser to **http://localhost:3000**. You should see the
MasterAlp landing page.

The dev server has **hot reload** — most code changes will reload the
page automatically. Schema changes (Prisma) and some config changes
require restarting the server: hit `Ctrl-C` in the terminal, then run
`npm run dev` again.

To stop the server, hit `Ctrl-C` in the terminal where it's running.

---

# Demo accounts

Use these to log into your local copy. They're created by the seed script
above.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@demo.edu` | `admin123` |
| Professor | `prof@demo.edu` | `prof123` |
| Student | `student@demo.edu` | `student123` |

**These passwords are obviously insecure** — they only work locally
because the seed script creates them. The deployed environments do not
have these accounts.

When you click around, the email-from-console output (because we set
`EMAIL_PROVIDER=console` in `.env`) will print to your dev server's
terminal. That's where things like password reset emails go in dev.

---

# The branching model

You're now ready to make changes. But before you do, here's how the repo
is organized so you don't accidentally break things.

## Two long-lived branches

```
                         ┌──────── auto-deploys to ────────┐
                         │                                 │
   feature branches ──►  dev   ────►   staging.masteralp.com
                         │
                         │ (after QA, Karan promotes)
                         ▼
                         main  ────►   masteralp.com (prod)
                         │
                         │
   hotfix branches  ──►  main  (then back-merged into dev)
```

- **`dev`** — every feature branch merges here first. When you push to
  `dev`, the staging environment auto-deploys within ~10 minutes.
- **`main`** — represents what's live in production. Only Karan promotes
  `dev` → `main` (after staging looks good).

## Branch naming conventions

| Type | Pattern | Example |
|---|---|---|
| Feature | `feature/<short-name>` | `feature/add-streak-bonus` |
| Bug fix | `fix/<short-name>` | `fix/login-redirect-loop` |
| Hotfix | `hotfix/<short-name>` | `hotfix/stripe-webhook-500` |
| Refactor | `refactor/<short-name>` | `refactor/extract-grading-logic` |
| Docs | `docs/<short-name>` | `docs/update-onboarding` |

Use lowercase, hyphens (not underscores). Keep names under ~40 chars.

## Branch protection rules

Both `dev` and `main` are **protected**. You **cannot**:

- Push directly to `dev` or `main`.
- Force-push to either.
- Merge a PR until CI passes (3 jobs: Lint & Type Check, Tests, Build).
- Merge a PR until Karan approves it.
- Delete either branch.

This is enforced by GitHub itself, not by social convention. If you try
to do any of these, GitHub rejects the operation.

---

# Day-to-day workflow

Here's the loop you'll do for every change, every day.

## 1. Pull the latest `dev`

```bash
git checkout dev
git pull origin dev
```

Always start a new branch from a fresh `dev`. If you skip this, you'll
end up with merge conflicts.

## 2. Create your feature branch

```bash
git checkout -b feature/your-thing
```

## 3. Make your changes

Edit files. Save them. The dev server picks up changes on the fly.

## 4. Commit your work

Commit early, commit often. Each commit should be a logical unit
("added the cancel button", "wired up the API call"), not a 2000-line
mega-commit.

```bash
git add path/to/file1.ts path/to/file2.tsx
git commit -m "feat(courses): add cancel-enrollment button"
```

(See the **Conventions** section for commit message format.)

## 5. Run quality checks **before pushing**

These three commands match what CI runs on the server. If they pass
locally, your CI run will pass too. Save yourself the round-trip:

```bash
npm run lint              # ESLint — catches bad patterns
npx tsc --noEmit          # TypeScript — catches type errors
npm test                  # Vitest — runs the unit test suite
npm run build             # Next.js build — catches build-time errors
```

If any fail, fix them before pushing.

## 6. Push your branch

```bash
git push -u origin feature/your-thing
```

The `-u` ("upstream") flag the first time tells git "remember that
this local branch tracks this remote branch" — after that, plain
`git push` works.

## 7. Open a pull request

In your terminal, you can use the GitHub CLI (`gh`):

```bash
gh pr create --base dev --title "Your title" --body "What this changes and why"
```

Or, in your browser:

1. Go to https://github.com/MasterAlp/MasterAlp.
2. GitHub will show a yellow banner: *"feature/your-thing had recent
   pushes. Compare & pull request."* Click that.
3. **Crucial:** the **base branch** dropdown should say `dev`, not
   `main`. If it says `main`, change it. (Hotfixes are the only
   exception — those target `main` directly, see later.)
4. Fill in the PR template (the form will be pre-populated with section
   headings).
5. Click **Create pull request**.

## 8. Wait for CI and review

After you create the PR, two things happen automatically:

1. **CI runs.** Three jobs (Lint & Type Check, Tests, Build) start
   immediately. Each takes about 1–3 minutes. You'll see them as
   yellow circles → green checkmarks at the bottom of the PR.
2. **Karan is auto-requested for review** (the
   [.github/CODEOWNERS](../.github/CODEOWNERS) file routes everything
   to him).

If CI fails, click on the failing job to see the error, fix the
problem locally, push another commit to your branch (the PR updates
automatically), and CI reruns.

## 9. Address review comments

Karan may ask for changes. Make them, push more commits to the same
branch, and reply to the comments. **Don't** force-push or rebase
during this time — it's blocked by branch protection anyway, but
also it loses the review history.

## 10. Merge

Once Karan approves and CI is green, the **Merge pull request** button
turns green. Either Karan or you can click it. Pick **Squash and
merge** (the default) — this collapses your branch's commits into one
clean commit on `dev`.

After merging:

```bash
# Back on your laptop:
git checkout dev
git pull origin dev
git branch -d feature/your-thing   # delete your local copy
```

---

# Quality checks before pushing — details

This section is what to do when one of the four quality gates fails
locally. (You'll save yourself round-trips through CI by reading this.)

## `npm run lint` failures

Lint failures fall into a few categories:

- **`prefer-const`** — you wrote `let x = ...` but never reassigned `x`.
  Change `let` to `const`.
- **`react/no-unescaped-entities`** — you have a literal apostrophe (`'`)
  in JSX text. Change it to `&apos;` or `&#39;`.
- **`@typescript-eslint/no-explicit-any`** — you used `any`. Pick a
  narrower type. If you genuinely don't know the shape, use `unknown`
  and narrow with type guards.
- **`react-hooks/rules-of-hooks`** — you have a hook (e.g. `useState`,
  `useEffect`) inside an `if` statement or after an early `return`. Move
  it above all conditional branches.
- **`react-hooks/set-state-in-effect`** — you call `setX(...)` inside a
  `useEffect`. The fix depends on the case; ask Karan if unsure.

To auto-fix the simple ones:

```bash
npx eslint --fix .
```

## `npx tsc --noEmit` failures

These are TypeScript compile errors. The most common:

- **"Property X does not exist on type Y"** — you're reading a field
  that the type doesn't declare. Either the type is wrong (fix it) or
  you're reading the wrong field (fix the call site).
- **"Type X is not assignable to type Y"** — you're passing the wrong
  shape into something. Adjust the argument or the parameter type.
- **"Cannot find module"** — you imported a package that isn't in
  `package.json`. Either install it (`npm install <pkg>`) or remove
  the import.

## `npm test` failures

Vitest failures show the failing assertion plus the test file. Open the
file, read the test, run it solo to iterate fast:

```bash
npx vitest run path/to/your.test.ts
# or in watch mode:
npx vitest path/to/your.test.ts
```

Test files live next to the code they test (or in `src/__tests__/`).

## `npm run build` failures

The Next.js build is the most picky — it'll catch issues that the dev
server tolerates. Common causes:

- **Server / client component mismatch.** A file with `"use client"` at
  the top can't import from a server-only file (one that uses `db`,
  `auth()`, etc.).
- **Environment variable missing at build time.** You referenced
  `process.env.SOMETHING` in code that runs during build.
- **Top-level `await` in a CommonJS context.** Refactor to put the
  `await` inside an async function.

If you see "ELIFECYCLE Command failed" with no obvious cause, scroll up
in the output — the real error is usually 30–80 lines above the bottom.

---

# PR requirements

When you open a PR into `dev`, here's what GitHub enforces:

## Required status checks

All three must pass before the **Merge** button activates:

| Check | What it does | Approx. time |
|---|---|---|
| **Lint & Type Check** | Runs `npm run lint` + `npx tsc --noEmit` | ~2 min |
| **Tests** | Runs `npm test` (Vitest) | ~2 min |
| **Build** | Runs `npm run build` (Next.js production build) | ~3 min |

If any fail, click the X next to the check name to read the log.

## Required review

You need **1 approval from a code owner**. The
[.github/CODEOWNERS](../.github/CODEOWNERS) file currently routes every
path to `@karanvazirani5`. As the team grows, ownership will be split by
directory.

If you push new commits after Karan's approval, **the approval is
dismissed** and you'll need it again. This is intentional — the approval
applies to the code at the moment of review.

## What you write in the PR description

The PR template has four sections — fill them all in:

- **Summary**: 1–4 sentences. What did you change? Why? Reference the
  issue or ticket if any.
- **Test plan**: Bulleted list of what you actually verified, locally.
  Be specific. "I clicked through and it worked" is not a test plan.
  "Logged in as student@demo.edu, joined a course with code TEST123,
  saw the course on /courses" is.
- **Risks & rollback**: What's the blast radius if this is wrong? For
  database migrations, include the schema diff.
- **Linked issues**: `Closes #N` or `Refs #N` if applicable.

---

# What happens after merge to `dev`

The moment your PR merges into `dev`, this happens automatically (you
don't run anything):

1. **CI runs again** on the new `dev` HEAD. (It already passed for your
   PR; running again on the merged commit is just safety.)
2. **The Deploy workflow fires** ([.github/workflows/deploy.yml](../.github/workflows/deploy.yml)).
3. **Cloud Build** ([cloudbuild.yaml](../cloudbuild.yaml)) executes:
   - Builds the Next.js production image (the **runtime image**).
   - Builds a separate **migrator image** that has the Prisma CLI.
   - Pushes both to Artifact Registry.
   - Runs the `atlas-staging-migrate` Cloud Run Job, which applies any
     pending Prisma migrations against the staging database.
   - Updates the `atlas-staging` Cloud Run service to the new image.
   - Hits `/api/health` to confirm it came up healthy.
4. About **10–12 minutes** after merge, your change is live at the
   staging URL.

To verify your change landed:

```bash
curl https://staging.masteralp.com/api/health
# or visit the URL in your browser
```

The `git_sha` field of the health response should match your commit.

If the deploy fails, you'll get a notification in GitHub Actions. Click
through to read the Cloud Build log. Most failures are environment-
related and Karan will need to investigate.

---

# What happens after merge to `main`

Same pipeline as above, but it deploys to **production** (`atlas` Cloud
Run service, https://masteralp.com).

**Only Karan opens dev → main PRs.** Don't open one yourself unless he
asks. Once promoted, prod is updated automatically — the same Cloud
Build pipeline runs with `_ENV=prod`.

If production breaks immediately after a deploy, the rollback is one
command (Karan's job):

```bash
gcloud run services update-traffic atlas \
  --to-revisions <previous-revision-name>=100 --region=us-central1
```

---

# Hotfix workflow

Hotfixes are the **one exception** to the dev → main flow. Use this when
prod is broken and waiting for a normal `dev` cycle isn't acceptable.

**This is a Karan-only path.** New developers don't initiate hotfixes
during their first weeks; just be aware they exist.

```bash
# Branch off main, not dev:
git checkout main
git pull origin main
git checkout -b hotfix/short-name

# Make the fix, commit, push:
git push -u origin hotfix/short-name

# Open a PR with `main` as the base branch.
# Merge after CI passes.

# Then back-merge into dev so dev doesn't fall behind:
git checkout dev
git pull origin dev
git merge main
git push origin dev
```

---

# Common commands cheat sheet

Bookmark this section. Most of your day-to-day comes from here.

## npm

| Command | What it does |
|---|---|
| `npm install` | Install all deps from `package.json`. |
| `npm install <pkg>` | Add a new runtime dep. |
| `npm install -D <pkg>` | Add a new dev dep (test tools, type defs). |
| `npm run dev` | Start the dev server (hot reload). |
| `npm run build` | Production build. |
| `npm run lint` | Run ESLint. |
| `npm test` | Run unit tests once (CI mode). |
| `npm run test:watch` | Run unit tests in watch mode. |
| `npm run test:coverage` | Run tests with coverage report. |
| `npm run test:e2e` | Run Playwright end-to-end tests. |

## Prisma (database)

| Command | What it does |
|---|---|
| `npx prisma db push` | Sync your local DB to `schema.prisma`. (Use this locally.) |
| `npm run db:seed` | Re-run the seed script. |
| `npm run db:studio` | Open a browser-based DB GUI on `localhost:5555`. |
| `npx prisma generate` | Regenerate the typed client (run after editing `schema.prisma`). |
| `npm run db:migrate -- <name>` | Create a new migration (devs editing the schema). |

## Docker

| Command | What it does |
|---|---|
| `docker compose up -d db redis` | Start local Postgres + Redis. |
| `docker compose ps` | List running containers. |
| `docker compose logs db` | Tail Postgres logs. |
| `docker compose down` | Stop containers (data preserved). |
| `docker compose down --volumes` | Stop AND wipe data. |

## Git workflow

| Command | What it does |
|---|---|
| `git checkout dev && git pull origin dev` | Sync local `dev` with remote. |
| `git checkout -b feature/x` | New branch off your current. |
| `git add <files>` | Stage changes for commit. |
| `git commit -m "..."` | Make a commit. |
| `git push -u origin feature/x` | First push of a new branch. |
| `git push` | Subsequent pushes. |
| `git status` | What's changed and what's staged. |
| `git diff` | Show unstaged changes. |
| `git log --oneline -10` | Last 10 commits. |
| `gh pr create --base dev` | Open a PR via the GitHub CLI. |
| `gh pr view --web` | Open the current branch's PR in your browser. |

---

# Code layout tour

Where to look for what.

## `src/app/` — Pages and API routes

This is Next.js App Router. **Folder structure = URL structure.**

```
src/app/
├── (marketing)/           # Routes that don't require auth (landing, login, signup)
├── student/               # /student/* pages
├── professor/             # /professor/* pages
├── admin/                 # /admin/* pages
├── api/                   # /api/* HTTP endpoints
│   ├── auth/              #   Auth (login, logout, password reset)
│   ├── courses/           #   Course CRUD
│   ├── cron/              #   Endpoints called by Cloud Scheduler
│   ├── health/            #   Health check (returns DB/storage/AI status)
│   └── ...
├── layout.tsx             # Root layout (HTML <head>, providers)
└── page.tsx               # Landing page
```

A file named `page.tsx` inside a folder makes that folder a route.
A file named `route.ts` inside `api/` makes that folder an HTTP endpoint.

## `src/components/` — React components

```
src/components/
├── ui/                    # Generic primitives (Button, Card, Dialog) — from shadcn
├── features/              # Feature-specific components, organized by domain
│   ├── assessments/
│   ├── courses/
│   ├── session/           # The "study session" flow
│   ├── study-plan/
│   └── ...
├── layout/                # Headers, sidebars, page shells
└── providers/             # React context providers (theme, query client)
```

## `src/lib/` — Server-side utilities

This is non-React server code: database client, auth helpers, external
service clients, business logic.

```
src/lib/
├── db.ts                  # Prisma client (the database)
├── auth.ts                # NextAuth setup
├── auth-paid.ts           # Paywall enforcement helpers
├── api-utils.ts           # Common HTTP response helpers
├── env.ts                 # Type-safe env-var parsing (Zod schema)
├── logger.ts              # Structured logger
├── storage.ts             # Storage abstraction (local / GCS / Supabase)
├── email/                 # Email sending (console / resend / sendgrid)
├── ai/                    # AI provider clients
└── services/              # Business logic, organized by domain
```

## `prisma/` — Database

```
prisma/
├── schema.prisma          # Data model. THIS is your source of truth.
├── migrations/            # Historical migrations. Don't run them locally.
└── seed.ts                # Seed script (creates demo data)
```

## `scripts/` — Operational scripts

These are scripts you run from the command line, not the app.

```
scripts/
├── deploy-cloud-run.sh         # Manual Cloud Run deploy (rarely needed)
├── setup-cloud-scheduler.sh    # Cron job setup (Karan only)
├── migrate.sh                  # Wrapper around prisma migrate commands
├── seed-*.ts                   # Various seeding scripts
└── build-onboarding-pdf.sh     # Regenerates the PDF version of this doc
```

## `.github/` — Repo automation

```
.github/
├── workflows/
│   ├── ci.yml              # Lint / Test / Build on every PR + push
│   └── deploy.yml          # Auto-deploy after CI passes on dev or main
├── CODEOWNERS              # Routes review requests
└── pull_request_template.md
```

---

# Conventions

## Commit message format

We use [Conventional Commits](https://www.conventionalcommits.org/).
Format:

```
<type>(<scope>): <short summary>

<longer body, optional>
```

**Types:** `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `style`,
`perf`, `ci`, `build`.

**Examples:**

```
feat(courses): add bulk-import enrollment from CSV

fix(auth): handle missing email field on Google OAuth callback

chore(deps): bump @prisma/client to 7.6.0
```

Keep the summary under 72 characters. Capitalize like a sentence; no
period at the end.

## TypeScript style

- **No `any`** (linter enforces). If you genuinely don't know the type,
  use `unknown` and narrow.
- **Prefer `const` over `let`** (linter enforces).
- **Avoid type assertions (`as Foo`)** unless you're proving something
  the compiler can't see.
- **Server-only code** uses async/await and goes in `src/lib/`. Mark
  with `import "server-only"` at the top if it should never reach
  the client.
- **Client components** start with `"use client"` at the top.

## Component naming

- React components are **PascalCase** in PascalCase files:
  `StreakBadge.tsx` exports `StreakBadge`.
- Hooks are **camelCase** starting with `use`: `useSession.ts`.
- Server actions and utilities are **camelCase**.

## Tests

- Unit tests live next to the code OR in `src/__tests__/`.
- File suffix is `.test.ts` or `.test.tsx`.
- Use Vitest (`describe`, `it`, `expect`). It's API-compatible with Jest.
- E2E tests go in `e2e/` and use Playwright.

---

# Troubleshooting CI failures

When CI fails on your PR, click the failing check name on the PR page.
You'll land in the GitHub Actions log.

## How to read the log

The output is a folded outline. The failed step has a red ✗. Click it
to expand. Scroll to the bottom for the actual error — but the **first**
error is usually the one to fix; later errors are downstream.

## Common failure patterns

### `Lint & Type Check` fails

- See the **Quality checks before pushing** section above. Fix locally,
  push another commit.
- If it passes locally but fails in CI, your local `node_modules` is
  probably out of sync. Run `npm ci` (clean install) and try again.

### `Tests` fails

- A test you didn't touch suddenly fails? It might be flaky. Re-run by
  pushing an empty commit:

  ```bash
  git commit --allow-empty -m "ci: rerun"
  git push
  ```

  If it fails twice, it's not flaky — it's broken. Investigate.

### `Build` fails

- Most often: a TypeScript error that `npx tsc --noEmit` didn't catch
  because Next.js build is stricter. Read the error, fix the file.
- "Module not found": you imported something from a path that doesn't
  exist or forgot to install a dep.

## CI passed but the deploy failed

If CI is green but the **Deploy to Cloud Run** workflow fails, that's an
infra issue, not a code issue. Ping Karan.

---

# Local environment troubleshooting

When something's wrong with your laptop setup.

## "Cannot connect to the database" / "ECONNREFUSED on port 5432"

The Postgres container isn't running.

```bash
docker compose up -d db
docker compose ps        # confirm it says healthy
```

If Docker Desktop isn't running, start it (whale icon in menu bar).

## "Prisma Client is out of sync"

You probably edited `prisma/schema.prisma` but didn't regenerate the
client.

```bash
npx prisma generate
```

If that doesn't fix it, also re-push the schema:

```bash
npx prisma db push
```

## "Port 3000 is already in use"

Another process has it. Either find and kill it:

```bash
lsof -i :3000
kill -9 <PID>
```

…or run the dev server on a different port:

```bash
PORT=3001 npm run dev
```

## "Module not found" after pulling new code

Someone added a dependency. Reinstall:

```bash
npm install
```

## My `.env` changes aren't taking effect

Next.js caches env vars. Quit the dev server (`Ctrl-C`) and restart it
(`npm run dev`).

## Database has weird state, I want to start over

```bash
docker compose down --volumes
docker compose up -d db redis
npx prisma db push
npm run db:seed
```

This is the "nuclear option" — wipes your local DB and reseeds. Takes
about 30 seconds end to end.

## Tests that pass locally fail on CI (or vice versa)

Usually a timezone or environment difference. Try:

```bash
TZ=UTC npm test           # match CI's timezone
```

Or `rm -rf node_modules && npm ci && npm test` for a totally clean run.

---

# Known gotchas

Things you'll run into that aren't bugs in your work — they're known
quirks of this codebase.

## The migration chain is broken on a fresh DB

Already covered above. **Use `prisma db push` locally, not
`prisma migrate deploy`.** Production runs migrations in their
historical order on a database that already has the right shape, so it
works there.

A "squash all migrations into a clean baseline" cleanup is a planned
future task. Until then, this is the reality.

## Stripe is in test mode

Both staging and production currently use Stripe **test** keys. Don't
use real credit cards. Use test card numbers from
https://docs.stripe.com/testing#cards (e.g. `4242 4242 4242 4242` with
any future date).

The "deferred live flip" is intentional — when the product is ready to
take real money, Karan will swap in live keys.

## Vercel project still exists but is being retired

You'll see a `.vercel/` directory and a `vercel.json` file. The
production deploy does **not** go through Vercel anymore — everything
runs on Google Cloud Run. The Vercel artifacts are vestigial; they'll
be removed in a planned cleanup phase. **Don't add anything to them.**

## Next.js docs at `node_modules/next/dist/docs/`

You'll see this referenced in `AGENTS.md`. The version of Next.js used
here has some breaking changes vs. the version most of the public
internet documents. **For Next.js APIs, prefer the docs in
`node_modules/next/dist/docs/`** over a Stack Overflow result.

## The `.next/` directory

This is a build artifact. It's gitignored. If something bizarre happens
("can't resolve this module that obviously exists"), nuke it:

```bash
rm -rf .next
npm run dev
```

---

# Where to find things

| What | Where |
|---|---|
| **Architecture overview** | [docs/architecture.md](architecture.md) |
| **High-level project tour** | [docs/project-overview.md](project-overview.md) |
| **Code map (which file does what)** | [docs/code-map.md](code-map.md) |
| **User flow diagrams** | [docs/user-flows.md](user-flows.md) |
| **Pilot (CS 47) success metrics** | [docs/pilot-scorecard.md](pilot-scorecard.md) |
| **Production runbook (deploys, rollback, ops)** | [PRODUCTION.md](../PRODUCTION.md) |
| **Incident response** | [docs/runbook.md](runbook.md) |
| **Public-facing project README** | [README.md](../README.md) |
| **Code-owner mapping** | [.github/CODEOWNERS](../.github/CODEOWNERS) |
| **CI workflow** | [.github/workflows/ci.yml](../.github/workflows/ci.yml) |
| **Deploy workflow** | [.github/workflows/deploy.yml](../.github/workflows/deploy.yml) |
| **Cloud Build config** | [cloudbuild.yaml](../cloudbuild.yaml) |

---

# Who to ask for what

For now, while the team is small:

- **Anything technical**: Karan (`@karanvazirani5`).
- **Anything product / pilot related**: Karan.
- **Account access / GitHub / GCP**: Karan.

Communication channels (Slack/Discord/email lists) will be set up as the
team grows. Until then, message Karan directly.

When asking for help, **include**:

1. What you're trying to do.
2. What you tried.
3. What happened (paste the error, don't paraphrase).
4. Whether you've checked this doc.

This makes it ~5x faster to help you.

---

# Appendix A — Required environment variables explained

Everything you might encounter in `.env.example`. Required for local dev
unless marked otherwise.

| Variable | Local? | Description |
|---|---|---|
| `DATABASE_URL` | ✅ | Pooled Postgres connection. Locally, points at the docker-compose container. |
| `DIRECT_URL` | ✅ | Direct Postgres connection (used by Prisma migrations). Locally, same as `DATABASE_URL`. |
| `NEXTAUTH_SECRET` | ✅ | JWT signing secret. Min 32 chars. **Must be unique per environment.** |
| `NEXTAUTH_URL` | ✅ | Full URL of the running app, e.g. `http://localhost:3000`. |
| `CRON_SECRET` | ✅ | Bearer token for `/api/cron/*` endpoints. Any random string locally. |
| `STORAGE_PROVIDER` | ✅ | `local` (dev), `gcs` (staging/prod), `supabase` (legacy prod). |
| `GCS_BUCKET` | only on GCS | Object storage bucket name (deployed envs only). |
| `GCS_PROJECT_ID` | only on GCS | GCP project ID (deployed envs only). |
| `SUPABASE_URL` | only on supabase | Supabase project URL (legacy prod). |
| `SUPABASE_SERVICE_ROLE_KEY` | only on supabase | Supabase service-role key (legacy prod). |
| `SUPABASE_STORAGE_BUCKET` | only on supabase | Supabase Storage bucket (legacy prod). |
| `EMAIL_PROVIDER` | ✅ | `console` (dev — prints to terminal), `resend`, `sendgrid`. |
| `EMAIL_FROM` | ✅ | "From" address for outbound emails, e.g. `MasterAlp <noreply@…>`. |
| `RESEND_API_KEY` | optional | Required if `EMAIL_PROVIDER=resend`. |
| `SENDGRID_API_KEY` | optional | Required if `EMAIL_PROVIDER=sendgrid`. |
| `OPENAI_API_KEY` | optional | Enables OpenAI features. Disabled if absent. |
| `ANTHROPIC_API_KEY` | optional | Enables Anthropic Claude features. |
| `GEMINI_API_KEY` | optional | Enables Google Gemini features. |
| `STRIPE_SECRET_KEY` | optional | Test keys (`sk_test_…`) only locally. |
| `STRIPE_PUBLISHABLE_KEY` | optional | `pk_test_…` for test mode. |
| `STRIPE_WEBHOOK_SECRET` | optional | `whsec_…` for verifying webhook signatures. |
| `STRIPE_STUDENT_PRICE_ID` | optional | `price_…` Stripe product ID. |
| `STRIPE_PROFESSOR_PRICE_ID` | optional | `price_…` Stripe product ID. |
| `CANVAS_URL` | optional | Canvas LMS URL for the OAuth integration. |
| `CANVAS_CLIENT_ID` | optional | Canvas OAuth app client ID. |
| `CANVAS_CLIENT_SECRET` | optional | Canvas OAuth app client secret. |
| `REDIS_URL` | optional | Distributed rate limiter; falls back to in-memory if absent. |
| `LOG_LEVEL` | optional | `debug`, `info` (default), `warn`, `error`. |
| `SENTRY_DSN` | optional | Error tracking. Disabled if absent. |
| `REQUIRE_EMAIL_VERIFICATION` | optional | Default `true` in prod, `false` in dev. |
| `NODE_ENV` | ✅ | `development` locally, `production` in deployed envs. |
| `SYLLABUS_FEATURE` | ✅ | Feature flag: `on` to enable the syllabus subsystem. |
| `SYLLABUS_UI_MODE` | ✅ | `v1` or `v2`. |
| `SYLLABUS_COUPLING_MODE` | ✅ | `soft` or `hard`. |
| `PILOT_PROMO_CODE` | optional | Promo code recognized at billing checkout. |

---

# Appendix B — Glossary

Project-specific terms you'll encounter in code, comments, and product
discussions.

| Term | Meaning |
|---|---|
| **Atlas** | Internal codename for the Cloud Run service that runs the app. The repo is `MasterAlp/MasterAlp` but the deployed service is `atlas` (prod) and `atlas-staging` (staging). |
| **MasterAlp** | The product brand. Spelled with capital A and L (`MasterAlp`), not `Masteralp`. |
| **Mission** | A discrete unit of study work in the student app — typically a topic broken into steps. |
| **Mastery Path** | The personalized learning sequence for a student in a course. Adapts based on assessment results. |
| **Syllabus** | Structured representation of the course schedule (weeks, topics, deliverables). Drives the mastery path. |
| **Deliberate Practice** | The type of exercise a student does inside a mission — focused on a specific weakness identified by a previous assessment. |
| **Intervention** | A system-triggered nudge (notification, email) when a student's behavior crosses some threshold (broken streak, falling behind). |
| **Assessment** | A quiz, exam, or benchmark created by a professor. Students take attempts. |
| **Attempt** | A student's specific instance of taking an assessment. |
| **Diagnostic Profile** | The data the system uses to model what a student knows and doesn't know. |
| **Concept / Topic / Chapter** | The hierarchy that organizes course material. Concepts are the smallest unit; topics aggregate concepts; chapters aggregate topics. |
| **CODEOWNERS** | The GitHub file that auto-routes review requests. Currently routes everything to Karan. |
| **WIF (Workload Identity Federation)** | The keyless auth method GitHub Actions uses to talk to GCP. No service account keys live in GitHub Secrets. |
| **Migrator job** | Cloud Run Job that runs `prisma migrate deploy` against the right env's database, called by Cloud Build before the runtime service is updated. |
| **Pilot** | The first paid deployment, with Prof. Paravastu's CS 47 course at SJSU. |

---

# Appendix C — First PR checklist

Print this page or keep it open in another tab. Tick off each item before
clicking "Create pull request" on your first one.

**Before opening the PR**

- [ ] I'm on a branch named `feature/x`, `fix/x`, or similar — not `dev`
      and not `main`.
- [ ] My branch is based on the latest `dev` (`git pull origin dev`
      before I branched).
- [ ] I ran `npm run lint` and it passed.
- [ ] I ran `npx tsc --noEmit` and it passed.
- [ ] I ran `npm test` and all tests pass.
- [ ] I ran `npm run build` and it succeeded.
- [ ] My commits are logical units, not one giant blob.
- [ ] My commit messages follow the `type(scope): summary` format.
- [ ] I did NOT commit my `.env` file. (Check with `git status`.)
- [ ] I did NOT commit any node_modules, .next/, or other build
      artifacts.

**Opening the PR**

- [ ] The base branch dropdown says `dev` (not `main`).
- [ ] I filled in **Summary** with what changed and why.
- [ ] I filled in **Test plan** with specific things I verified.
- [ ] I filled in **Risks & rollback** if there's any meaningful risk.
- [ ] I linked any related issue.

**While the PR is open**

- [ ] CI is green (all 3 checks passed).
- [ ] I requested Karan's review (CODEOWNERS does this automatically;
      verify it actually happened).
- [ ] When Karan leaves comments, I respond to each (either making the
      change or explaining why not).

**After merging**

- [ ] I'm not the one promoting `dev` → `main` unless Karan asked me to.
- [ ] I deleted my local feature branch (`git branch -d feature/x`).
- [ ] I checked that staging deployed cleanly
      (https://staging.masteralp.com/api/health returns 200).

---

*End of doc. If something is missing or unclear, that's a doc bug —*
*open a PR to fix it. The fastest way to learn the codebase is to write*
*about it.*
