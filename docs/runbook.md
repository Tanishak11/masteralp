# MasterAlp Ops Runbook

The lean ops doc for running MasterAlp in production. Audience: Karan + future on-call.

Production stack: **Vercel (web) + GCP (Cloud Run + Cloud SQL + Memorystore + GCS)**.

---

## Required env vars (production)

| Var | Why it's required |
|---|---|
| `DATABASE_URL` / `DIRECT_URL` | Postgres (pooled / direct). Cloud SQL connection strings. |
| `NEXTAUTH_SECRET` / `NEXTAUTH_URL` | Auth. Generate secret with `openssl rand -base64 32`. |
| `CRON_SECRET` | Vercel cron auth header. Generate same way. |
| `STORAGE_PROVIDER=gcs` + `GCS_BUCKET` + `GCS_PROJECT_ID` | Materials storage. |
| `REDIS_URL` | **Hard requirement.** `rateLimitAsync()` throws on first call without it (multi-instance Cloud Run can't share in-memory state). Use Memorystore. |
| `SENTRY_DSN` | Error tracking. Without it we have no production visibility. |
| `EMAIL_PROVIDER=resend` + `RESEND_API_KEY` + `EMAIL_FROM` | Email verification + transactional. |
| One of `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY` | AI features fall back to templates without one. |

Optional but recommended: `REQUIRE_EMAIL_VERIFICATION` (defaults to `true` in prod), `LOG_LEVEL`.

---

## GCP Cloud Run deploy

Deploy script: [scripts/deploy-gcp.sh](../scripts/deploy-gcp.sh).

```sh
GCP_PROJECT_ID=masteralp-prod ./scripts/deploy-gcp.sh
```

**One-time setup per environment:**
1. Create the Cloud Run service (the script does this on first run).
2. Set env vars in the Cloud Run console: Service → Edit & Deploy New Revision → Variables. Don't put secrets in the deploy script.
3. Enable Cloud SQL Auth Proxy attachment if using Cloud SQL.
4. Attach the Memorystore VPC connector for Redis.
5. Cloud Run min-instances=0, max-instances=3 (set in the deploy script). To scale higher, adjust both there and verify Memorystore tier.

**Smoke test after deploy:**
```sh
curl https://<service-url>/api/health | jq
```
Expect `status: "healthy"`, `db.status: "connected"`, `redis.status: "connected"`, `storage.status: "ok"`.

---

## /api/health

Single source of truth for liveness. Used by:
- Cloud Run health probes (gates DB + storage; Redis being down does *not* take the service offline)
- Manual checks
- (future) Pingdom / uptime monitor

Response shape:
```json
{
  "status": "healthy" | "unhealthy",
  "db":      { "status": "connected" | "disconnected", "latencyMs": 12 },
  "storage": { "status": "ok" | "degraded" | "error", "provider": "gcs", "latencyMs": 84 },
  "redis":   { "status": "connected" | "not_configured" | "error", "latencyMs": 4 },
  "ai":      { "configured": true, "providers": { "anthropic": true } }
}
```

In production, `redis.status === "error"` is logged at `ERROR` level so Sentry alerts fire — but the endpoint still returns 200 so we don't take traffic offline. Treat it as "fix this within the hour."

---

## Sentry alerts

Project: create one Next.js project per environment (`masteralp-prod`, `masteralp-staging`).

**Alert rules to create (Sentry → Alerts → Create Alert Rule):**

1. **High-severity issues → Karan's email, immediate**
   - When: A new issue is created
   - If: `level` equals `error` or `fatal`
   - Then: Send email to `<karan-email>`
2. **Issue frequency spike → Karan's email**
   - When: An issue is seen more than `20` times in `1 hour`
   - Then: Send email to `<karan-email>`
3. **Health check failure pattern → Karan's email**
   - When: An issue is seen with tag `route:/api/health`
   - Then: Send email to `<karan-email>` immediately

PII: `sendDefaultPii: false` is set in [src/lib/error-tracking.ts](../src/lib/error-tracking.ts). User context is only forwarded as `id` + `role`, never email. Don't change this without thinking about FERPA.

---

## Backups

**Cloud SQL:** Automated daily backups → enabled in console, retained 7 days. Point-in-time recovery: enabled.

Quarterly drill (calendar reminder): restore latest backup to a sandbox instance, run `npm run prisma:migrate status` against it, confirm it's restorable. Document any deviation here.

**GCS materials bucket:** Object versioning enabled, 30-day retention. No drill needed; restore is a single object copy.

---

## Common deploy issues

| Symptom | Likely cause | Fix |
|---|---|---|
| 500s on `/api/auth/register` immediately after deploy | `REDIS_URL` not set in Cloud Run env | Set it, redeploy |
| Login works in staging but not prod | `REQUIRE_EMAIL_VERIFICATION` defaults to true in prod; user hasn't verified | Have them check inbox or re-send verification |
| `/api/health` returns `storage: { status: "error" }` | GCS service account missing `storage.objectAdmin` on the bucket | Grant role, redeploy |
| Sentry shows zero events but app is live | `SENTRY_DSN` env var typo or missing | Verify in Cloud Run env vars; restart |
| AI features return template fallback strings | No AI provider key set, or all keys are placeholders (`sk-...`, etc.) | Set a real key |
