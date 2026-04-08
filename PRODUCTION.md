# Atlas — Production Checklist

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
| `STORAGE_PROVIDER` | Optional | `local` (default) or `gcs` for Google Cloud Storage |
| `GCS_BUCKET` | If GCS | Cloud Storage bucket name |
| `GCS_PROJECT_ID` | If GCS | GCP project ID |
| `EMAIL_PROVIDER` | Optional | `console` (default), `sendgrid`, or `resend` |
| `SENDGRID_API_KEY` | If SendGrid | SendGrid API key |
| `RESEND_API_KEY` | If Resend | Resend API key |
| `EMAIL_FROM` | Optional | Sender address (default: `Atlas <noreply@atlas.edu>`) |
| `REDIS_URL` | Optional | Enables distributed rate limiting for multi-instance deployments |

## Cron Jobs

Configure these in your hosting platform (Vercel Cron, Cloud Scheduler, etc.):

| Schedule | Endpoint | Auth | Purpose |
|----------|----------|------|---------|
| Daily 6:00 UTC | `POST /api/cron/streak-reset` | Bearer `CRON_SECRET` | Reset broken streaks |
| Hourly | `POST /api/cron/assessment-close` | Bearer `CRON_SECRET` | Close expired assessments, auto-submit attempts |
| Sunday 14:00 UTC | `POST /api/cron/weekly-digest` | Bearer `CRON_SECRET` | Send weekly summary emails |

All cron endpoints fail closed — they return 500 if `CRON_SECRET` is not configured.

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
- [ ] Set up WAF rules if using Cloudflare/AWS
- [ ] Review CORS policy if adding external API consumers
- [ ] Enable email verification flow

## Monitoring

- [x] `/api/health` endpoint with DB + storage connectivity checks
- [x] AI provider status reporting in health check
- [x] Structured JSON logging in production (`src/lib/logger.ts`)
- [x] Error tracking hooks in all error boundaries (`src/lib/error-tracking.ts`)
- [ ] Connect to Sentry/Datadog (uncomment in `error-tracking.ts`)
- [ ] Set up uptime monitoring on `/api/health`
- [ ] Configure log drain (Vercel → Datadog/Papertrail/etc.)

## Email

- [x] Email service abstraction with multiple providers (`src/lib/email/provider.ts`)
- [x] HTML email templates (intervention, retake, digest, graded, password reset)
- [x] SendGrid and Resend provider implementations
- [x] Password reset email flow
- [ ] Configure `EMAIL_PROVIDER` and API key in production
- [ ] Verify SPF/DKIM/DMARC for sending domain
- [ ] Test email delivery in staging

## Canvas LMS Integration

Atlas integrates with Canvas LMS for OAuth2-based connection, roster sync, and grade passback. The feature is fully implemented (`src/lib/services/lms.ts`, `src/app/api/integrations/lms/`) and exposed via the admin Integrations page.

- [x] OAuth2 authorize / token exchange / refresh flow
- [x] Roster sync (fetch Canvas enrollments → create or match Atlas users)
- [x] Grade passback (`pushGrades`) for Atlas assessments
- [x] Token storage with auto-refresh on expiry
- [x] Admin UI: connect dialog and sync panel
- [x] Integration test (`src/__tests__/lms-sync-api.test.ts`)
- [ ] Register Atlas as a Developer Key in your Canvas instance: **Canvas Admin → Developer Keys → + Developer Key → API Key**
  - Redirect URI: `https://your-domain/api/integrations/lms/callback`
  - Required scopes: `url:GET|/api/v1/courses`, `url:GET|/api/v1/courses/:course_id/enrollments`, `url:POST|/api/v1/courses/:course_id/assignments/:id/submissions/:user_id`
- [ ] Set production env vars (uncomment in `.env.example`):
  ```
  CANVAS_URL="https://your-school.instructure.com"
  CANVAS_CLIENT_ID="<from Canvas Developer Key>"
  CANVAS_CLIENT_SECRET="<from Canvas Developer Key>"
  ```
- [ ] Test the OAuth round-trip in staging before enabling for professors

## Storage

- [x] Storage abstraction layer (`src/lib/storage.ts`)
- [x] Local filesystem provider for development
- [x] Google Cloud Storage provider for production
- [x] Materials service wired through storage abstraction
- [ ] Set `STORAGE_PROVIDER=gcs` and configure `GCS_BUCKET` in production
- [ ] Create Cloud Storage bucket with appropriate IAM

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
docker build -t atlas .

# Run
docker run -p 3000:3000 \
  -e DATABASE_URL="..." \
  -e NEXTAUTH_SECRET="..." \
  -e NEXTAUTH_URL="https://your-domain.com" \
  -e CRON_SECRET="..." \
  atlas

# Or use docker-compose
docker compose up
```

## GCP Cloud Run

```bash
# Deploy using the provided script
./scripts/deploy-cloud-run.sh [PROJECT_ID] [REGION]

# Or manually:
gcloud builds submit --tag gcr.io/PROJECT_ID/atlas .
gcloud run deploy atlas \
  --image gcr.io/PROJECT_ID/atlas \
  --region us-central1 \
  --platform managed \
  --allow-unauthenticated \
  --port 3000

# Set up Cloud Scheduler for cron jobs:
gcloud scheduler jobs create http atlas-streak-reset \
  --schedule="0 6 * * *" \
  --uri="https://YOUR-SERVICE-URL/api/cron/streak-reset" \
  --http-method=POST \
  --headers="Authorization=Bearer YOUR_CRON_SECRET"
```
