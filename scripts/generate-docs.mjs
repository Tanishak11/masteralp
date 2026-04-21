#!/usr/bin/env node

/**
 * MasterAlp Documentation Generator
 *
 * Scans the codebase and regenerates /docs/ files with up-to-date
 * information about the project structure, routes, models, and flows.
 *
 * Usage:
 *   node scripts/generate-docs.mjs          # one-shot generation
 *   node scripts/generate-docs.mjs --watch  # watch mode (regenerates on file changes)
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const DOCS_DIR = path.join(ROOT, "docs");
const SRC = path.join(ROOT, "src");

const timestamp = () => new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";

// ─── Helpers ───────────────────────────────────────────────────────

function walk(dir, filter = () => true) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir.toString(), entry.name);
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === "generated") continue;
    if (entry.isDirectory()) {
      results.push(...walk(full, filter));
    } else if (filter(full)) {
      results.push(full);
    }
  }
  return results;
}

function relative(filePath) {
  return path.relative(ROOT, filePath).replace(/\\/g, "/");
}

// ─── Scanners ──────────────────────────────────────────────────────

function scanApiRoutes() {
  const apiDir = path.join(SRC, "app", "api");
  const routes = walk(apiDir, (f) => f.endsWith("route.ts") || f.endsWith("route.js"));
  return routes.map((r) => {
    const rel = path.relative(apiDir, r).replace(/\\/g, "/");
    const routePath = "/" + rel
      .replace(/\/route\.(ts|js)$/, "")
      .replace(/\[\.\.\.([^\]]+)\]/g, "*")
      .replace(/\[([^\]]+)\]/g, ":$1");
    // Try to detect HTTP methods from the file
    const content = fs.readFileSync(r, "utf-8");
    const methods = [];
    for (const m of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
      if (new RegExp(`export\\s+(async\\s+)?function\\s+${m}\\b`).test(content)) {
        methods.push(m);
      }
    }
    return { path: routePath === "/" ? "/api" : `/api${routePath}`, methods, file: relative(r) };
  });
}

function scanPages() {
  const appDir = path.join(SRC, "app");
  const pages = walk(appDir, (f) => f.endsWith("page.tsx") || f.endsWith("page.ts") || f.endsWith("page.jsx"));
  return pages
    .filter((p) => !p.includes("/api/"))
    .map((p) => {
      const rel = path.relative(appDir, p).replace(/\\/g, "/");
      const route = "/" + rel
        .replace(/\/page\.(tsx|ts|jsx)$/, "")
        .replace(/\(([^)]+)\)\//g, "")
        .replace(/\[([^\]]+)\]/g, ":$1");
      return { route: route === "/" ? "/" : route.replace(/\/$/, ""), file: relative(p) };
    });
}

function scanPrismaModels() {
  const schemaPath = path.join(ROOT, "prisma", "schema.prisma");
  if (!fs.existsSync(schemaPath)) return [];
  const content = fs.readFileSync(schemaPath, "utf-8");
  const models = [];
  const re = /^model\s+(\w+)\s*\{/gm;
  let match;
  while ((match = re.exec(content)) !== null) {
    models.push(match[1]);
  }
  return models;
}

function scanEnums() {
  const schemaPath = path.join(ROOT, "prisma", "schema.prisma");
  if (!fs.existsSync(schemaPath)) return [];
  const content = fs.readFileSync(schemaPath, "utf-8");
  const enums = [];
  const re = /^enum\s+(\w+)\s*\{([^}]+)\}/gm;
  let match;
  while ((match = re.exec(content)) !== null) {
    const values = match[2].trim().split(/\s+/).filter((v) => v && !v.startsWith("//"));
    enums.push({ name: match[1], values });
  }
  return enums;
}

function scanServices() {
  const servicesDir = path.join(SRC, "lib", "services");
  if (!fs.existsSync(servicesDir)) return [];
  return fs.readdirSync(servicesDir)
    .filter((f) => f.endsWith(".ts") || f.endsWith(".js"))
    .map((f) => ({
      name: f.replace(/\.(ts|js)$/, ""),
      file: `src/lib/services/${f}`,
    }));
}

function scanComponents() {
  const compDir = path.join(SRC, "components");
  if (!fs.existsSync(compDir)) return [];
  const dirs = fs.readdirSync(compDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const files = walk(path.join(compDir, d.name), (f) => f.endsWith(".tsx") || f.endsWith(".ts"));
      return { name: d.name, count: files.length };
    });
  return dirs;
}

function countLines(dir) {
  const files = walk(dir, (f) => /\.(tsx?|jsx?|mjs)$/.test(f));
  let total = 0;
  for (const f of files) {
    total += fs.readFileSync(f, "utf-8").split("\n").length;
  }
  return total;
}

// ─── Generators ────────────────────────────────────────────────────

function generateProjectOverview(data) {
  const { apiRoutes, pages, models, enums, services, components } = data;
  const ts = timestamp();

  return `# MasterAlp — Project Overview

> **Last generated:** ${ts}

MasterAlp is an adaptive learning platform that connects professors, students, and university administrators. It goes beyond traditional LMS tools by using **confidence-aware grading**, **misconception detection**, and **AI-generated study plans** to help students learn more effectively and help professors identify who needs help.

---

## Quick Stats

| Metric | Count |
|--------|-------|
| API Routes | ${apiRoutes.length} |
| Pages | ${pages.length} |
| Database Models | ${models.length} |
| Enums | ${enums.length} |
| Service Modules | ${services.length} |
| Component Folders | ${components.length} |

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
| \`src/app/\` | Next.js App Router — all pages and API routes |
| \`src/app/(auth)/\` | Login, register, password reset, email verification |
| \`src/app/professor/\` | Professor dashboard, courses, assessments, analytics |
| \`src/app/student/\` | Student dashboard, study plans, progress, retakes |
| \`src/app/admin/\` | Admin dashboard, user management, audit log |
| \`src/app/api/\` | ${apiRoutes.length} REST API endpoints |
| \`src/components/\` | Reusable UI components (shadcn/ui + feature-specific) |
| \`src/lib/services/\` | Core business logic (${services.length} modules) |
| \`src/lib/ai/\` | AI provider abstraction (OpenAI, Anthropic, Gemini) |
| \`src/lib/auth.ts\` | NextAuth v5 configuration |
| \`src/lib/db.ts\` | Prisma client singleton |
| \`prisma/schema.prisma\` | Database schema (${models.length} models) |
| \`prisma/seed.ts\` | Demo data seeding script |

For a complete file map, see [code-map.md](code-map.md).

---

## Key API Routes

${(() => {
  const groups = {};
  for (const r of apiRoutes) {
    const parts = r.path.split("/").filter(Boolean);
    const group = parts.length >= 2 ? parts[1] : "root";
    if (!groups[group]) groups[group] = [];
    groups[group].push(r);
  }
  return Object.entries(groups)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([group, routes]) => `- **${group}** — ${routes.length} endpoints`)
    .join("\n");
})()}

---

## Database Models (${models.length})

${models.map((m) => `\`${m}\``).join(", ")}

---

## Authentication and User Roles

MasterAlp uses **NextAuth v5** with a credentials provider (email + password, bcrypt hashing) and JWT sessions. There are four roles:

| Role | Access | Description |
|------|--------|-------------|
| \`UNIVERSITY_ADMIN\` | \`/admin/*\` | Manage users, audit logs, integrations, compliance |
| \`PROFESSOR\` | \`/professor/*\` | Create courses, assessments, view analytics |
| \`TEACHING_ASSISTANT\` | \`/professor/*\` | Same access as Professor |
| \`STUDENT\` | \`/student/*\` | Take assessments, study plans, track progress |

---

## Where Each Role's Flow Lives in the Code

- **Professor flow:** \`src/app/professor/\` (pages) + \`src/app/api/courses/\`, \`/api/professor/\` (APIs) + \`src/lib/services/\`
- **Student flow:** \`src/app/student/\` (pages) + \`src/app/api/student/\`, \`/api/attempts/\`, \`/api/study-plans/\`, \`/api/retakes/\` (APIs)
- **Admin flow:** \`src/app/admin/\` (pages) + \`src/app/api/admin/\` (APIs)

For detailed user flows, see [user-flows.md](user-flows.md).

---

## How the App Starts and Data Flows

1. **Entry:** Next.js App Router serves \`src/app/layout.tsx\` → routing based on URL
2. **Auth check:** Middleware and page-level session checks redirect unauthenticated users to \`/login\`
3. **Role routing:** After login, \`/dashboard\` redirects to the role-specific dashboard
4. **Data fetching:** Pages use React Query to call API routes → API routes use \`requireAuth()\` → Prisma for DB
5. **AI features:** Route through \`src/lib/ai/provider.ts\` to OpenAI, Anthropic, or Gemini
6. **Real-time:** Server-sent events via \`/api/notifications/stream\`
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
`;
}

function generateCodeMap(data) {
  const { apiRoutes, pages, services, components } = data;
  const ts = timestamp();

  return `# MasterAlp — Code Map

> **Last generated:** ${ts}

---

## Pages (${pages.length})

| Route | File |
|-------|------|
${pages
  .sort((a, b) => a.route.localeCompare(b.route))
  .map((p) => `| \`${p.route}\` | \`${p.file}\` |`)
  .join("\n")}

---

## API Routes (${apiRoutes.length})

| Route | Methods | File |
|-------|---------|------|
${apiRoutes
  .sort((a, b) => a.path.localeCompare(b.path))
  .map((r) => `| \`${r.path}\` | ${r.methods.join(", ") || "—"} | \`${r.file}\` |`)
  .join("\n")}

---

## Services (${services.length})

| Module | File |
|--------|------|
${services.map((s) => `| ${s.name} | \`${s.file}\` |`).join("\n")}

---

## Component Folders (${components.length})

| Folder | Files |
|--------|-------|
${components
  .sort((a, b) => a.name.localeCompare(b.name))
  .map((c) => `| \`${c.name}/\` | ${c.count} |`)
  .join("\n")}
`;
}

// ─── Main ──────────────────────────────────────────────────────────

function generate() {
  console.log(`[docs] Scanning codebase...`);

  const data = {
    apiRoutes: scanApiRoutes(),
    pages: scanPages(),
    models: scanPrismaModels(),
    enums: scanEnums(),
    services: scanServices(),
    components: scanComponents(),
  };

  console.log(`[docs] Found: ${data.apiRoutes.length} API routes, ${data.pages.length} pages, ${data.models.length} models, ${data.services.length} services`);

  fs.mkdirSync(DOCS_DIR, { recursive: true });

  // Generate project-overview.md (dynamic)
  fs.writeFileSync(path.join(DOCS_DIR, "project-overview.md"), generateProjectOverview(data));
  console.log(`[docs] ✓ docs/project-overview.md`);

  // Generate code-map.md (dynamic)
  fs.writeFileSync(path.join(DOCS_DIR, "code-map.md"), generateCodeMap(data));
  console.log(`[docs] ✓ docs/code-map.md`);

  // Update timestamps in user-flows.md and architecture.md (static content, just update timestamp)
  for (const file of ["user-flows.md", "architecture.md"]) {
    const filePath = path.join(DOCS_DIR, file);
    if (fs.existsSync(filePath)) {
      let content = fs.readFileSync(filePath, "utf-8");
      content = content.replace(
        /> \*\*Last generated:\*\* .*/,
        `> **Last generated:** ${timestamp()}`
      );
      fs.writeFileSync(filePath, content);
      console.log(`[docs] ✓ docs/${file} (timestamp updated)`);
    }
  }

  console.log(`[docs] Done! Documentation updated at ${timestamp()}`);
}

// ─── Watch Mode ────────────────────────────────────────────────────

function watchMode() {
  console.log(`[docs] Starting watch mode...`);
  console.log(`[docs] Watching: src/, prisma/`);
  console.log(`[docs] Press Ctrl+C to stop.\n`);

  generate(); // initial generation

  let debounce = null;
  const onChange = (eventType, filename) => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => {
      console.log(`\n[docs] Change detected: ${filename || "unknown"}`);
      generate();
    }, 1000);
  };

  // Watch src/ and prisma/
  for (const dir of [SRC, path.join(ROOT, "prisma")]) {
    if (fs.existsSync(dir)) {
      fs.watch(dir, { recursive: true }, onChange);
    }
  }
}

// ─── Entry Point ───────────────────────────────────────────────────

const args = process.argv.slice(2);
if (args.includes("--watch") || args.includes("-w")) {
  watchMode();
} else {
  generate();
}
