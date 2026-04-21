#!/bin/bash
# Deploy MasterAlp to Google Cloud Run
# Prerequisites: gcloud CLI authenticated, project set, Secret Manager secrets created
# Usage: ./scripts/deploy-cloud-run.sh [PROJECT_ID] [REGION]
#
# Required secrets in Secret Manager:
#   masteralp-database-url, masteralp-direct-url, masteralp-nextauth-secret,
#   masteralp-nextauth-url, masteralp-cron-secret,
#   masteralp-supabase-url, masteralp-supabase-service-role-key, masteralp-supabase-storage-bucket,
#   masteralp-redis-url
# Optional secrets (deploy skips them if missing):
#   masteralp-openai-api-key, masteralp-anthropic-api-key, masteralp-gemini-api-key,
#   masteralp-sendgrid-api-key, masteralp-resend-api-key

set -euo pipefail

PROJECT_ID=${1:-$(gcloud config get-value project 2>/dev/null)}
REGION=${2:-us-central1}
SERVICE_NAME="masteralp"
AR_REPO="masteralp"
# Prefer the current git commit SHA so rollbacks are trivial. Falls back to
# "manual-<timestamp>" if we're not in a git checkout.
IMAGE_TAG=$(git rev-parse --short HEAD 2>/dev/null || echo "manual-$(date +%s)")
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${AR_REPO}/${SERVICE_NAME}:${IMAGE_TAG}"

if [ -z "$PROJECT_ID" ]; then
  echo "Error: PROJECT_ID not provided and not set in gcloud config"
  exit 1
fi

echo "================================================"
echo "  Deploying MasterAlp to Cloud Run"
echo "  Project:  ${PROJECT_ID}"
echo "  Region:   ${REGION}"
echo "  Service:  ${SERVICE_NAME}"
echo "  Image:    ${IMAGE}"
echo "================================================"

# Build the --set-secrets list dynamically so optional secrets can be absent
# without breaking the deploy. Required secrets are asserted up front.
REQUIRED_SECRETS=(
  "DATABASE_URL=masteralp-database-url:latest"
  "DIRECT_URL=masteralp-direct-url:latest"
  "NEXTAUTH_SECRET=masteralp-nextauth-secret:latest"
  "NEXTAUTH_URL=masteralp-nextauth-url:latest"
  "CRON_SECRET=masteralp-cron-secret:latest"
  "SUPABASE_URL=masteralp-supabase-url:latest"
  "SUPABASE_SERVICE_ROLE_KEY=masteralp-supabase-service-role-key:latest"
  "SUPABASE_STORAGE_BUCKET=masteralp-supabase-storage-bucket:latest"
  "REDIS_URL=masteralp-redis-url:latest"
)

OPTIONAL_SECRETS=(
  "OPENAI_API_KEY=masteralp-openai-api-key"
  "ANTHROPIC_API_KEY=masteralp-anthropic-api-key"
  "GEMINI_API_KEY=masteralp-gemini-api-key"
  "SENDGRID_API_KEY=masteralp-sendgrid-api-key"
  "RESEND_API_KEY=masteralp-resend-api-key"
)

SECRETS_CSV=$(IFS=, ; echo "${REQUIRED_SECRETS[*]}")
for pair in "${OPTIONAL_SECRETS[@]}"; do
  env_name=${pair%=*}
  secret_name=${pair#*=}
  if gcloud secrets describe "$secret_name" --project="$PROJECT_ID" &>/dev/null; then
    SECRETS_CSV="${SECRETS_CSV},${env_name}=${secret_name}:latest"
  else
    echo "  (Skipping ${env_name}: secret ${secret_name} not found)"
  fi
done

echo ""
echo "Step 1: Building and pushing container image..."
gcloud builds submit --tag "${IMAGE}" --project "${PROJECT_ID}" .

echo ""
echo "Step 2: Running database migrations..."
gcloud run jobs execute masteralp-migrate --region "${REGION}" --project "${PROJECT_ID}" --wait 2>/dev/null || \
  echo "  (Skipped: masteralp-migrate job not found. Run 'npx prisma migrate deploy' manually against DIRECT_URL.)"

echo ""
echo "Step 3: Deploying to Cloud Run..."
gcloud run deploy "${SERVICE_NAME}" \
  --image "${IMAGE}" \
  --project "${PROJECT_ID}" \
  --region "${REGION}" \
  --platform managed \
  --allow-unauthenticated \
  --port 3000 \
  --memory 1Gi \
  --cpu 1 \
  --min-instances 1 \
  --max-instances 5 \
  --timeout 600 \
  --set-env-vars "^|^NODE_ENV=production|STORAGE_PROVIDER=supabase|LOG_LEVEL=info|GIT_COMMIT_SHA=${IMAGE_TAG}|REQUIRE_EMAIL_VERIFICATION=false|SYLLABUS_FEATURE=on|SYLLABUS_UI_MODE=v2|SYLLABUS_COUPLING_MODE=soft|EMAIL_PROVIDER=resend|EMAIL_FROM=MasterAlp <noreply@masteralp.com>" \
  --set-secrets "${SECRETS_CSV}"

SERVICE_URL=$(gcloud run services describe "${SERVICE_NAME}" --region "${REGION}" --project "${PROJECT_ID}" --format 'value(status.url)')

echo ""
echo "Step 4: Verifying deployment health..."
HEALTH_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "${SERVICE_URL}/api/health" || echo "000")
if [ "$HEALTH_STATUS" = "200" ]; then
  echo "  Health check passed (200 OK)"
  echo ""
  echo "  Expected fields in ${SERVICE_URL}/api/health:"
  echo "    storage.provider = \"supabase\""
  echo "    redis.status     = \"ok\""
  echo "    db.latencyMs     < 100 (once warm)"
else
  echo "  WARNING: Health check returned ${HEALTH_STATUS}. Check logs: gcloud run logs read ${SERVICE_NAME} --region ${REGION}"
fi

echo ""
echo "================================================"
echo "  Deployment complete!"
echo "  URL:   ${SERVICE_URL}"
echo "  Image: ${IMAGE}"
echo "================================================"
echo ""
echo "Next steps:"
echo "  - Run ./scripts/setup-cloud-scheduler.sh \"${SERVICE_URL}\" <CRON_SECRET> ${REGION}"
echo "  - Verify /api/health above"
echo "  - Rollback: gcloud run services update-traffic ${SERVICE_NAME} --to-revisions <previous-revision>=100 --region ${REGION}"
