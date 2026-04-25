# MasterAlp — Production Checklist

## Branching & deploy flow

- `dev`  → staging   (`atlas-staging`, `staging.masteralp.com`)
- `main` → prod      (`atlas`, `masteralp.com`)

Day-to-day: feature branch → PR into `dev` → 1 approval from `@karanvazirani5`
+ green CI → merge → staging auto-deploys. After QA, PR `dev` → `main` to
ship to prod.

Hotfix path: branch off `main`, PR straight to `main`, then back-merge
`main` → `dev` to keep dev in sync.

Branch protection rules apply to both branches; admin (Karan) can bypass
for hotfixes / direct-pushes.

## Pre-Deploy

- [ ] Set all environment variables in production (see `.env.example`)
- [ ] Generate a strong `NEXTAUTH_SECRET` (`openssl rand -base64 32`)
- [ ] Generate a strong `CRON_SECRET` (`openssl rand -base64 32`)
- [ ] Ensure `NEXTAUTH_URL` matches your production domain exactly
- [ ] Run database migrations: `npm run db:deploy`
- [ ] Run seed script if fresh database: `npm run db:seed`
- [ ] Verify health check: `GET /api/health`

## Environment Variables

| Variable | Required | Notes |
|----------|----------|-------|
| `DATABASE_URL` | Yes | Pooled PostgreSQL connection (port 6543 for Supabase) |
| `DIRECT_URL` | Recommended | Direct connection for migrations |
| `NEXTAUTH_SECRET` | Yes | Min 32 characters, unique per environment |
| `NEXTAUTH_URL` | Yes (non-Vercel) | Full URL including `https://` |
| `AUTH_TRUST_HOST` | Vercel only | Set to `true` |
| `GEMINI_API_KEY` | Optional | Enables Gemini-powered AI features |
| `ANTHROPIC_API_KEY` | Optional | Enables Claude-powered AI features |
| `OPENAI_API_KEY` | Optional | Enables OpenAI-powered AI features |
| `CRON_SECRET` | **Required** | Protects cron endpoints — fails closed if missing |
| `LOG_LEVEL` | Optional | `info` (default), `debug`, `warn`, `error` |
| `STORAGE_PROVIDER` | Yes on Vercel | `local` (dev), `supabase` (recommended on Vercel), or `gcs` |
| `SUPABASE_URL` | If supabase | e.g. `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | If supabase | Supabase project's service role key (bypasses RLS) |
| `SUPABASE_STORAGE_BUCKET` | If supabase | Bucket name (default: `materials`) |
| `GCS_BUCKET` | If GCS | Cloud Storage bucket name |
| `GCS_PROJECT_ID` | If GCS | GCP project ID |
| `EMAIL_PROVIDER` | Optional | `console` (default), `sendgrid`, or `resend` |
| `SENDGRID_API_KEY` | If SendGrid | SendGrid API key |
| `RESEND_API_KEY` | If Resend | Resend API key |
| `EMAIL_FROM` | Optional | Sender address (default: `MasterAlp <noreply@masteralp.edu>`) |
| `REDIS_URL` | Optional | Enables distributed rate limiting for multi-instance deployments |

## Cron Jobs

Already wired via `vercel.json` — Vercel will discover and schedule these
on the next deploy. Each route accepts both `GET` (Vercel Cron) and `POST`
(manual curl) via a shared `cronHandler` in `src/lib/cron-auth.ts`.

| Schedule | Endpoint | Auth | Purpose |
|----------|----------|------|---------|
| Daily 06:00 UTC | `/api/cron/streak-reset` | Bearer `CRON_SECRET` | Reset broken streaks |
| Daily 00:00 UTC | `/api/cron/assessment-close` | Bearer `CRON_SECRET` | Close expired assessments, auto-submit attempts |
| Sunday 14:00 UTC | `/api/cron/weekly-digest` | Bearer `CRON_SECRET` | Send weekly summary emails |

**Vercel Hobby limitation:** the free tier caps cron frequency at
**once per day per job**. This is why `assessment-close` is daily instead
of hourly. The consequence: an assessment that closes mid-day will stay
in `PUBLISHED` state (and keep accepting attempts) until the nightly cron
at 00:00 UTC — a worst-case 24h delay. In practice this is fine for
classroom-scale usage. If you need real hourly closure:

- **Upgrade to Vercel Pro** ($20/mo): changes `vercel.json` to
  `"schedule": "0 * * * *"` and you're done.
- **Or use an external cron service** on the free tier:
  - Sign up at https://cron-job.org (free, 60-second resolution).
  - Add a job hitting `https://masteralp-platform-mu.vercel.app/api/cron/assessment-close`
    every hour.
  - Add header `Authorization: Bearer <CRON_SECRET>`.
  - Remove `assessment-close` from `vercel.json` so it's not scheduled
    twice.

**Auth:** Vercel Cron automatically includes `Authorization: Bearer
<CRON_SECRET>` on requests when that env var is set on the project — no
additional signing required. All routes fail closed: they return 500 if
`CRON_SECRET` isn't configured and 401 if the header doesn't match.

**To trigger manually for testing:**
```
curl -X POST https://masteralp-platform-mu.vercel.app/api/cron/streak-reset \
  -H "Authorization: Bearer $CRON_SECRET"
```

## Security

- [x] Security headers (CSP, HSTS, X-Frame-Options) in `next.config.ts`
- [x] Rate limiting on auth, search, AI, and export endpoints
- [x] Zod validation on all user-facing API inputs
- [x] Role-based access control in middleware and API routes
- [x] Course ownership / enrollment checks on all data API routes
- [x] TEACHING_ASSISTANT role support in auth system
- [x] Password reset flow with secure token
- [x] Registration rate limiting (5/min) and login rate limiting (10/min)
- [x] `poweredByHeader: false`
- [x] Email verification gate at login (set `REQUIRE_EMAIL_VERIFICATION=true` in production to enforce)
- [ ] Set up WAF rules if using Cloudflare/AWS
- [ ] Review CORS policy if adding external API consumers

## Monitoring

- [x] `/api/health` endpoint with DB + storage connectivity checks
- [x] AI provider status reporting in health check
- [x] Structured JSON logging in production (`src/lib/logger.ts`)
- [x] Error tracking hooks in all error boundaries (`src/lib/error-tracking.ts`)
- [x] Sentry integration (dynamic-load; set `SENTRY_DSN` to activate)
- [ ] Set up uptime monitoring on `/api/health` (see below)
- [ ] Configure log drain (Vercel → Datadog/Papertrail/etc.)

**Activating Sentry (2 minutes):**
1. Create a free account at https://sentry.io → **Create Project** → choose
   **Next.js** → copy the DSN from Settings → Client Keys.
2. Add it to Vercel: `printf '<dsn>' | vercel env add SENTRY_DSN production`.
3. Redeploy. `captureException` calls throughout the codebase will now
   forward to Sentry in addition to the structured logger. No other code
   changes needed — the SDK is lazy-loaded, so projects without a DSN pay
   zero cost.

**Uptime monitoring — pick one (free tier, 2 minutes):**
- **UptimeRobot** (recommended): https://uptimerobot.com → Add Monitor →
  HTTP(s) → `https://masteralp-platform-mu.vercel.app/api/health` → keyword
  `"status":"healthy"` → 5-minute interval → add your email under Alert
  Contacts. Free tier gives 50 monitors at 5-minute resolution.
- **Better Stack** (nicer UI): https://betterstack.com/uptime → same idea.
- **Vercel's built-in "Checks"** (Pro plan): Project Settings → Monitoring.

Set the monitor to alert on:
- HTTP status != 200
- Response body doesn't contain `"status":"healthy"`
- Response time > 5s

## Email

- [x] Email service abstraction with multiple providers (`src/lib/email/provider.ts`)
- [x] HTML email templates (intervention, retake, digest, graded, password reset)
- [x] SendGrid and Resend provider implementations (`resend` SDK installed)
- [x] Password reset email flow
- [ ] Configure `EMAIL_PROVIDER` and API key in production (see below)
- [ ] Verify SPF/DKIM/DMARC for sending domain
- [ ] Test email delivery in staging

**Activating Resend (3 minutes, recommended):**
1. Sign up at https://resend.com (free tier: 100 emails/day, 3k/month).
2. **Add a domain** → enter the domain you want to send from
   (e.g. `masteralp.edu`). Resend will show you 3 DNS records to add:
   - `SPF` — TXT record on the root
   - `DKIM` — TXT record on `resend._domainkey.<your-domain>`
   - `DMARC` — TXT record on `_dmarc.<your-domain>` (optional but strongly
     recommended)
3. Add the DNS records in your domain registrar. Wait for Resend to mark
   them **Verified** (usually 1–15 minutes).
4. Dashboard → **API Keys** → create a key with send permissions.
5. Add to Vercel:
   ```
   printf 'resend'                      | vercel env add EMAIL_PROVIDER production
   printf '<api-key>'                   | vercel env add RESEND_API_KEY production
   printf 'MasterAlp <noreply@your.edu>'    | vercel env add EMAIL_FROM production
   ```
6. Redeploy. Password resets, verification emails, and weekly digests will
   now go through Resend instead of logging to Vercel stdout.

**If you don't have a domain yet:** Resend lets you send from
`onboarding@resend.dev` without SPF/DKIM setup. Good for immediate testing,
NOT for production — every email will say "via resend.dev" and some
providers will flag them.

## Canvas LMS Integration

MasterAlp integrates with Canvas LMS for OAuth2-based connection, roster sync, and grade passback. The feature is fully implemented (`src/lib/services/lms.ts`, `src/app/api/integrations/lms/`) and exposed via the admin Integrations page.

- [x] OAuth2 authorize / token exchange / refresh flow
- [x] Roster sync (fetch Canvas enrollments → create or match MasterAlp users)
- [x] Grade passback (`pushGrades`) for MasterAlp assessments
- [x] Token storage with auto-refresh on expiry
- [x] Admin UI: connect dialog and sync panel
- [x] Integration test (`src/__tests__/lms-sync-api.test.ts`)
- [ ] Register MasterAlp as a Developer Key in your Canvas instance: **Canvas Admin → Developer Keys → + Developer Key → API Key**
  - Redirect URI: `https://your-domain/api/integrations/lms/callback`
  - Required scopes: `url:GET|/api/v1/courses`, `url:GET|/api/v1/courses/:course_id/enrollments`, `url:POST|/api/v1/courses/:course_id/assignments/:id/submissions/:user_id`
- [ ] Set production env vars (uncomment in `.env.example`):
  ```
  CANVAS_URL="https://your-school.instructure.com"
  CANVAS_CLIENT_ID="<from Canvas Developer Key>"
  CANVAS_CLIENT_SECRET="<from Canvas Developer Key>"
  ```
- [ ] Test the OAuth round-trip in staging before enabling for professors

## Adaptive Learning Engine

MasterAlp's flagship differentiator. The full loop is wired end-to-end and
production-ready as of the `20260408000000_adaptive_learning_foundation`
migration.

- [x] **Confidence-aware grading** — every practice answer carries a
      confidence rating (1-5). Persisted via `/api/student/practice-score`.
- [x] **Calibration feedback loop** — `analyzeResponse()` returns plain-English
      verdict + coaching tip after each response. `computeCalibrationTrend()`
      surfaces recent direction (improving / declining / stable).
- [x] **Misconception taxonomy** — `ErrorType` enum with 7 categories
      (CONCEPTUAL / PROCEDURAL / COMPUTATIONAL / CARELESS / TERMINOLOGY /
      PREREQUISITE / UNCATEGORISED). Heuristic classifier in
      `error-classifier.ts` runs on every wrong answer; AI labeller can be
      added behind the same interface.
- [x] **Per-error practice targeting** — `getDominantErrorPatterns()` queries
      labelled responses by frequency × recency. Injected into the practice
      test AI prompt with a "30% of questions should target these error
      patterns" directive.
- [x] **Recency decay in mission ranking** — `recencyMultiplier()` gently
      down-weights stale missions (60+ days = 0.65× score) so fresh
      recommendations rise.
- [x] **Adaptive plan regeneration** — `markStudyPlansStaleForStudent()`
      triggered after assessment grading and mission completion.
      `clearStaleMarker()` runs after successful regeneration. Frontend
      shows a "your plan is refreshing" banner when stale.
- [x] **Concept prerequisite graph schema** — `ConceptPrerequisite` model
      with strength + provenance. Population strategy is the next session.

**Activation:** apply migrations with `npx prisma migrate deploy`. The
heuristic classifier runs automatically — no extra configuration needed.

## Materials Intelligence (Knowledge Graph)

- [x] **Text extraction** — PDF (unpdf), DOCX (mammoth), TXT, Markdown
- [x] **Semantic chunking** — section-aware, 1500-token targets, 200-token
      overlap, heading detection
- [x] **AI material analysis** — gpt-4o-mini extracts summaries, key
      takeaways, topics, concepts, formulas, testable content, learning
      objectives, recommended uses
- [x] **Knowledge graph linking** — extracted topics/concepts auto-link to
      course Topic / Concept tables with link provenance (EXACT / FUZZY /
      AI_INFERRED / MANUAL / UNLINKED) and confidence scoring
- [x] **Manual relink UI** — `KnowledgeGraphPanel` lets professors fix
      unlinked items with a one-click picker. Manual links are preserved
      across re-analysis.
- [x] **Bidirectional traceability** — `Question.sourceMaterialId`,
      `AssessmentMaterial`, `StudyPlanMaterial` junction tables let you
      query "what materials built this exam?" and "which assessments
      depend on this material?"
- [x] **Material usage view** — professor materials detail page now shows
      assessment count, study plan count, question count, recent
      assessments built from the material, and the linkage breakdown
      (exact / manual / fuzzy / unlinked) as a stacked bar.
- [x] **Coverage analysis** — per-topic and per-concept material counts,
      list of uncovered curriculum entities
- [x] **Student recommendations** — weak-topic, pre-assessment,
      remediation, and recent material surfacing
- [ ] **Vector embeddings** for semantic retrieval (currently TF-IDF)
- [ ] **Question-level chunk traceability** — schema is ready, generation
      pipeline wiring is the next session

## Storage

- [x] Storage abstraction layer (`src/lib/storage.ts`)
- [x] Local filesystem provider for development
- [x] **Supabase Storage provider** (recommended on Vercel — same project as the DB, no new vendor surface)
- [x] Google Cloud Storage provider (alternative)
- [x] Materials service wired through storage abstraction
- [ ] On Vercel: `STORAGE_PROVIDER=supabase`, create a `materials` bucket in Supabase, set `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`
- [ ] Or for GCS: `STORAGE_PROVIDER=gcs` + `GCS_BUCKET` + appropriate IAM

**Why Vercel needs this:** Vercel's serverless filesystem is read-only
(except for `/tmp`, which is ephemeral). The default `local` provider will
fail on every upload with `EROFS: read-only file system`. Pick a cloud
provider before deploying.

**Supabase Storage setup (3 minutes):**
1. Supabase dashboard → Storage → New bucket → name it `materials` (private
   is fine; MasterAlp reads/writes with the service role key and bypasses RLS).
2. Project Settings → API → copy **Project URL** into `SUPABASE_URL`.
3. Project Settings → API → copy the **service_role** key into
   `SUPABASE_SERVICE_ROLE_KEY`. Never expose this to the browser.
4. Set `STORAGE_PROVIDER=supabase` and `SUPABASE_STORAGE_BUCKET=materials`.
5. Redeploy. Upload should work immediately.

## AI Provider

- [x] Unified AI provider abstraction (`src/lib/ai/provider.ts`)
- [x] All services use provider abstraction (no direct `openai` imports)
- [x] Supports Gemini, Anthropic (Claude), OpenAI, and fallback templates
- [x] Professor can configure preferred provider in Settings
- [ ] Set at least one AI API key for full functionality

## Performance

- [x] Database indexes on high-traffic queries
- [x] Standalone Next.js output for Docker
- [x] Dynamic imports for heavy client components
- [x] Bundle analyzer (`npm run analyze`)
- [ ] Enable CDN caching for static assets
- [x] Redis-backed rate limiting available (set `REDIS_URL` for multi-instance)
- [ ] Add connection pooling (PgBouncer) if not using Supabase

## Backups

- [ ] Enable automated PostgreSQL backups (daily)
- [ ] Test backup restoration procedure
- [ ] Document RTO/RPO targets

**Supabase (your current database):**
- **Free tier:** Daily automated backups retained for 2 days.
  Dashboard → Database → Backups. Use the **Restore** button to clone
  into a new project if you need to roll back.
- **Pro tier ($25/mo):** Daily backups retained for 7 days + point-in-time
  recovery (PITR). If you're running real classes, upgrade — 2 days of
  retention is not enough.
- **Self-managed fallback:** `pg_dump` to your `DIRECT_URL` on a schedule
  and ship the dump to S3 / Supabase Storage. Example:
  ```
  pg_dump "$DIRECT_URL" --no-owner --no-acl \
    | gzip > masteralp-$(date +%Y%m%d).sql.gz
  ```

**Restore drill (run this quarterly, not just once):**
1. In Supabase, create a new "restore" project.
2. Dashboard → Database → Backups → pick yesterday's backup → **Restore**
   into the new project.
3. Point a `.env.restore` at the restore project's DATABASE_URL and run
   `npx prisma db pull` — confirm the schema diff is empty.
4. Run `npm run test:e2e` (or a smoke-test subset) against the restore
   project to confirm reads + writes work.
5. Tear the restore project down. Record the drill date in this doc.

**RTO / RPO targets (starting point — adjust for your scale):**
- **RPO** (data loss window): 24h on Supabase Free, 5m on Supabase Pro with
  PITR. Pick the tier that matches your risk tolerance.
- **RTO** (time-to-restore): ~30 min on Supabase Free (backup clone is
  manual), ~5 min on Pro with PITR. Document who on the team has the
  Supabase dashboard credentials so restore doesn't block on finding them.

## Scaling

The current architecture supports ~1000 concurrent users on a single instance.
For higher scale:

1. **Database**: Move to managed PostgreSQL with read replicas
2. **Rate limiting**: Set `REDIS_URL` to enable distributed rate limiting (already supported)
3. **Email**: Use a queue (Cloud Tasks/SQS) for bulk sends
4. **SSE**: Move to a dedicated WebSocket server or use Ably/Pusher
5. **Search**: Add PostgreSQL full-text search indexes or Elasticsearch
6. **File storage**: Already abstracted — just set `STORAGE_PROVIDER=gcs`

## Docker

```bash
# Build
docker build -t masteralp .

# Run
docker run -p 3000:3000 \
  -e DATABASE_URL="..." \
  -e NEXTAUTH_SECRET="..." \
  -e NEXTAUTH_URL="https://your-domain.com" \
  -e CRON_SECRET="..." \
  masteralp

# Or use docker-compose
docker compose up
```

## GCP Cloud Run — automated pipeline

The standard path is **branch-driven**, not manual. Pushing to `dev` deploys
to staging; pushing to `main` deploys to prod. You don't run scripts.

```
                         ┌───────── push to `main` ───────────┐
                         │                                    │
PR  ─►  dev branch  ─►   │  GitHub Actions CI                 │
        (merged via PR)  │  (lint / typecheck / test / build) │
                         │           │ if green               │
                         │           ▼                        │
                         │  deploy.yml (workflow_run)         │
                         │           │                        │
                         │           ▼                        │
                         │  Cloud Build (cloudbuild.yaml)     │
                         │   ├─ build runtime + migrator      │
                         │   ├─ run atlas-${env}-migrate Job  │
                         │   ├─ deploy Cloud Run service      │
                         │   └─ /api/health gate              │
                         └────────────────────────────────────┘
                                          │
                                          ▼
                          atlas (prod) or atlas-staging (staging)
```

**Branch → environment → service → DB:**

| Branch | Env | Cloud Run service | Postgres | Domain |
|---|---|---|---|---|
| `dev`  | staging | `atlas-staging` | `atlas_staging` on VM `atlas-db` | `staging.masteralp.com` |
| `main` | prod    | `atlas`         | (Supabase, until Phase 3 cuts to `atlas_prod`) | `masteralp.com` |

### Manual deploy (rarely needed)

```bash
# Manual deploy of the current commit to staging (or prod). Goes through
# the same Cloud Build pipeline, just bypasses the GitHub Actions trigger.
./scripts/deploy-cloud-run.sh --env=staging
./scripts/deploy-cloud-run.sh --env=prod
```

### Cloud Scheduler

Idempotent setup script — re-run any time without harm.

```bash
./scripts/setup-cloud-scheduler.sh --env=staging
./scripts/setup-cloud-scheduler.sh --env=prod
```

Creates / updates three jobs per env:
- `<prefix>-streak-reset`        (daily 6am UTC)
- `<prefix>-assessment-close`    (daily midnight UTC)
- `<prefix>-weekly-digest`       (Sunday 2pm UTC)

`<prefix>` is `atlas` for prod, `atlas-staging` for staging.

### Rollback

Every deploy tags the image with the commit SHA. To roll back, re-route
traffic without rebuilding:

```bash
gcloud run services update-traffic atlas \
  --to-revisions <previous-revision-name>=100 \
  --region=us-central1
```

List revisions with `gcloud run revisions list --service=atlas --region=us-central1`.

### Postgres VM — staging operations

The staging Postgres lives on a private GCE VM (`atlas-db`, `e2-small`,
no public IP). Reach it through Identity-Aware Proxy:

```bash
# Open a psql session via IAP-tunneled SSH:
gcloud compute ssh atlas-db --zone=us-central1-a --tunnel-through-iap \
  --command="sudo -u postgres psql -d atlas_staging"

# Forward 5432 locally for prisma migrate / GUI clients:
gcloud compute ssh atlas-db --zone=us-central1-a --tunnel-through-iap \
  -- -L 15432:localhost:5432 -N
# then in another terminal:
DATABASE_URL='postgresql://atlas_staging_app:<pw>@localhost:15432/atlas_staging' \
  npx prisma studio
```

Backups run nightly at 03:17 UTC on the VM (`/usr/local/bin/atlas-pg-backup.sh`),
upload to `gs://masteralp-db-backups/atlas_<env>/<ts>.sql.gz`, and auto-prune
after 30 days via the bucket's lifecycle policy.
