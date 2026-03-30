# Atlas — Professor Platform

An assessment and learning platform for professors and students. Professors can create courses, build assessments with varied question types, set retake/recovery policies, and view diagnostic analytics. Students take assessments and receive AI-powered diagnostics and remediation plans.

## Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack)
- **Database**: SQLite via Prisma + better-sqlite3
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

# Generate Prisma client and run migrations
npx prisma migrate dev

# Seed the database with demo data
npm run db:seed

# Start the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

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
