# Atlas — Professor Platform

An assessment and learning platform for professors and students. Professors can create courses, build assessments with varied question types, set retake/recovery policies, and view diagnostic analytics. Students take assessments and receive AI-powered diagnostics and remediation plans.

## Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack)
- **Database**: PostgreSQL via Prisma
- **Auth**: NextAuth v5 (credentials provider, JWT sessions)
- **UI**: Tailwind CSS 4, Base UI, shadcn components
- **State**: React Query, Zustand

## Getting Started

### Prerequisites

- Node.js 18+
- npm

### Setup

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env

# Apply schema to your database (use DIRECT_URL for Supabase — see Deploy section)
npx prisma db push

# Seed the database with demo data
npm run db:seed

# Start the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Deploy to Vercel

### 1. Database (Supabase)

Create a project and copy the **Prisma** connection strings from **Connect → ORMs → Prisma**. You need both:

- **Pooled** → use as `DATABASE_URL` (port `6543`, usually includes `pgbouncer=true`).
- **Direct** → use as `DIRECT_URL` (port `5432` on the pooler host, or the URI Supabase labels for migrations).

Encode special characters in the password inside the URI (e.g. `*` → `%2A`). If you see TLS errors locally, add `&uselibpqcompat=true` to the query string (see `.env.example`).

Sync schema and seed **once** against production (from your machine, with production URLs in `.env` or inline):

```bash
npx prisma db push
npm run db:seed
```

### 2. GitHub

Push this repo to GitHub (Vercel imports from Git).

### 3. Vercel project

1. [vercel.com/new](https://vercel.com/new) → **Import** your repo.
2. Framework: Next.js (auto-detected). **Build Command:** `npm run build` (default). **Install:** `npm install` (runs `postinstall` → `prisma generate`).
3. **Environment Variables** (Production — add Preview too if you want preview deploys to work):

| Name | Value |
|------|--------|
| `DATABASE_URL` | Same pooled Postgres URL as local |
| `DIRECT_URL` | Same direct URL as local |
| `NEXTAUTH_SECRET` | Long random string (e.g. `openssl rand -base64 32`) |
| `NEXTAUTH_URL` | `https://YOUR-PROJECT.vercel.app` (use your real deployment URL) |
| `AUTH_TRUST_HOST` | `true` (helps NextAuth behind Vercel) |
| `OPENAI_API_KEY` | Optional |

4. **Deploy**. After the first deploy, confirm `NEXTAUTH_URL` matches the live URL exactly (including `https`), then **Redeploy** if you changed it.

### 4. CLI (optional)

If you use the Vercel CLI (`npm i -g vercel`):

```bash
vercel link
vercel env pull .env.vercel.local   # optional: sync env for local prod-like runs
vercel --prod
```

After deploy, log in with the seeded demo accounts if you ran `db:seed` against that database.

### Demo Accounts

| Role      | Email                | Password      |
|-----------|----------------------|---------------|
| Professor | professor@atlas.edu  | password123   |
| Student   | alex@atlas.edu       | password123   |
| Student   | maria@atlas.edu      | password123   |

All student accounts use `password123`.

## Scripts

| Command           | Description                              |
|-------------------|------------------------------------------|
| `npm run dev`     | Start dev server                         |
| `npm run build`   | Production build                         |
| `npm run db:seed` | Seed database with demo data             |
| `npm run db:reset`| Reset database and re-seed               |
| `npm run db:studio`| Open Prisma Studio (database browser)   |
