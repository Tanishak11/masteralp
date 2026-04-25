#!/bin/bash
# Deploy MasterAlp to Google Cloud Run.
#
# Usage:
#   ./scripts/deploy-cloud-run.sh --env=<staging|prod> [--project=ID] [--region=us-central1]
#
# Most days you don't need to run this manually — pushing to `main` (prod) or
# `dev` (staging) triggers the automated pipeline (.github/workflows/deploy.yml
# → cloudbuild.yaml). Use this script for ad-hoc deploys, hotfixes, or to
# debug an env without going through GitHub.
#
# Per-env secret prefix conventions in Secret Manager:
#   prod:    atlas-*           e.g. atlas-database-url
#   staging: atlas-staging-*   e.g. atlas-staging-database-url
#
# Required secrets (per env):
#   <prefix>-database-url, <prefix>-direct-url,
#   <prefix>-nextauth-secret, <prefix>-nextauth-url, <prefix>-cron-secret,
#   atlas-stripe-secret-key, atlas-stripe-publishable-key,
#   atlas-stripe-webhook-secret, atlas-stripe-student-price-id,
#   atlas-stripe-professor-price-id      (Stripe is shared across envs in test mode)
#
# Optional secrets (deploy skips them if missing):
#   atlas-openai-api-key, atlas-anthropic-api-key, atlas-gemini-api-key,
#   atlas-sendgrid-api-key, atlas-resend-api-key
#
# Required Cloud Run Job (run separately, before this script):
#   atlas-prod-migrate    (created Phase 2)
#   atlas-staging-migrate (created Phase 2)

set -euo pipefail

# ── Argument parsing ───────────────────────────────────────────────────────
ENV=""
PROJECT_ID=""
REGION="us-central1"

for arg in "$@"; do
  case "$arg" in
    --env=*)     ENV="${arg#*=}" ;;
    --project=*) PROJECT_ID="${arg#*=}" ;;
    --region=*)  REGION="${arg#*=}" ;;
    -h|--help)
      grep '^# ' "$0" | sed 's/^# //'
      exit 0
      ;;
    *)
      echo "Unknown argument: $arg" >&2
      echo "Run with --help for usage." >&2
      exit 1
      ;;
  esac
done

if [ -z "$ENV" ]; then
  echo "Error: --env=<staging|prod> is required" >&2
  exit 1
fi
if [ "$ENV" != "prod" ] && [ "$ENV" != "staging" ]; then
  echo "Error: --env must be 'prod' or 'staging' (got: $ENV)" >&2
  exit 1
fi

PROJECT_ID=${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}
if [ -z "$PROJECT_ID" ]; then
  echo "Error: --project not provided and not set in gcloud config" >&2
  exit 1
fi

# ── Per-env config ─────────────────────────────────────────────────────────
if [ "$ENV" = "prod" ]; then
  SERVICE_NAME="atlas"
  SECRET_PREFIX="atlas"
  MIGRATOR_JOB="atlas-prod-migrate"
  MIN_INSTANCES=1
  MAX_INSTANCES=5
  EMAIL_FROM="MasterAlp <noreply@masteralp.com>"
  # Prod still on Supabase storage until Phase 3 cuts it over to GCS.
  STORAGE_PROVIDER="supabase"
  USE_VPC_CONNECTOR=false
else
  SERVICE_NAME="atlas-staging"
  SECRET_PREFIX="atlas-staging"
  MIGRATOR_JOB="atlas-staging-migrate"
  MIN_INSTANCES=0
  MAX_INSTANCES=2
  EMAIL_FROM="MasterAlp Staging <staging@masteralp.com>"
  STORAGE_PROVIDER="gcs"
  USE_VPC_CONNECTOR=true
fi

AR_REPO="atlas"
IMAGE_TAG=$(git rev-parse --short HEAD 2>/dev/null || echo "manual-$(date +%s)")
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${AR_REPO}/${SERVICE_NAME}:${IMAGE_TAG}"
MIGRATOR_IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${AR_REPO}/atlas:${IMAGE_TAG}-migrator"

echo "================================================"
echo "  Deploying MasterAlp ($ENV) to Cloud Run"
echo "  Project:        ${PROJECT_ID}"
echo "  Region:         ${REGION}"
echo "  Service:        ${SERVICE_NAME}"
echo "  Secret prefix:  ${SECRET_PREFIX}-*"
echo "  Migrator job:   ${MIGRATOR_JOB}"
echo "  Image:          ${IMAGE}"
echo "================================================"

# ── Secret list (env-aware prefix for env-specific secrets;
#    Stripe + AI + email keys stay on the shared `atlas-` prefix) ──────────
REQUIRED_SECRETS=(
  "DATABASE_URL=${SECRET_PREFIX}-database-url:latest"
  "DIRECT_URL=${SECRET_PREFIX}-direct-url:latest"
  "NEXTAUTH_SECRET=${SECRET_PREFIX}-nextauth-secret:latest"
  "NEXTAUTH_URL=${SECRET_PREFIX}-nextauth-url:latest"
  "CRON_SECRET=${SECRET_PREFIX}-cron-secret:latest"
  "STRIPE_SECRET_KEY=atlas-stripe-secret-key:latest"
  "STRIPE_PUBLISHABLE_KEY=atlas-stripe-publishable-key:latest"
  "STRIPE_WEBHOOK_SECRET=atlas-stripe-webhook-secret:latest"
  "STRIPE_STUDENT_PRICE_ID=atlas-stripe-student-price-id:latest"
  "STRIPE_PROFESSOR_PRICE_ID=atlas-stripe-professor-price-id:latest"
)

# Supabase secrets only belong on prod until Phase 3 cuts it over.
if [ "$STORAGE_PROVIDER" = "supabase" ]; then
  REQUIRED_SECRETS+=(
    "SUPABASE_URL=atlas-supabase-url:latest"
    "SUPABASE_SERVICE_ROLE_KEY=atlas-supabase-service-role-key:latest"
    "SUPABASE_STORAGE_BUCKET=atlas-supabase-storage-bucket:latest"
    "REDIS_URL=atlas-redis-url:latest"
  )
fi

OPTIONAL_SECRETS=(
  "OPENAI_API_KEY=atlas-openai-api-key"
  "ANTHROPIC_API_KEY=atlas-anthropic-api-key"
  "GEMINI_API_KEY=atlas-gemini-api-key"
  "SENDGRID_API_KEY=atlas-sendgrid-api-key"
  "RESEND_API_KEY=atlas-resend-api-key"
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

# ── Env vars ───────────────────────────────────────────────────────────────
ENV_VARS="NODE_ENV=production"
ENV_VARS="${ENV_VARS}|STORAGE_PROVIDER=${STORAGE_PROVIDER}"
ENV_VARS="${ENV_VARS}|LOG_LEVEL=info"
ENV_VARS="${ENV_VARS}|GIT_COMMIT_SHA=${IMAGE_TAG}"
ENV_VARS="${ENV_VARS}|REQUIRE_EMAIL_VERIFICATION=false"
ENV_VARS="${ENV_VARS}|SYLLABUS_FEATURE=on"
ENV_VARS="${ENV_VARS}|SYLLABUS_UI_MODE=v2"
ENV_VARS="${ENV_VARS}|SYLLABUS_COUPLING_MODE=soft"
ENV_VARS="${ENV_VARS}|EMAIL_PROVIDER=resend"
ENV_VARS="${ENV_VARS}|EMAIL_FROM=${EMAIL_FROM}"
ENV_VARS="${ENV_VARS}|PILOT_PROMO_CODE=MONKEY"
if [ "$STORAGE_PROVIDER" = "gcs" ]; then
  ENV_VARS="${ENV_VARS}|GCS_BUCKET=masteralp-materials-${ENV}"
  ENV_VARS="${ENV_VARS}|GCS_PROJECT_ID=${PROJECT_ID}"
fi

# ── Build, migrate, deploy, verify ─────────────────────────────────────────
echo ""
echo "Step 1: Building runtime + migrator images..."
# We rely on Cloud Build via the gcloud submit; cloudbuild.yaml builds both
# the runtime and the migrator image. For an ad-hoc deploy bypassing the
# pipeline, we'd need separate builds — keeping this simple for now.
gcloud builds submit --config=cloudbuild.yaml \
  --substitutions=_ENV=${ENV},COMMIT_SHA=${IMAGE_TAG} \
  --region="${REGION}" --project="${PROJECT_ID}" .

# cloudbuild.yaml already runs the migrator + deploy + health check, so the
# work below is largely a no-op safety net for cases where someone bypassed
# the pipeline (`gcloud builds submit --tag ...`) and just wants the deploy.

VPC_FLAGS=""
if $USE_VPC_CONNECTOR; then
  VPC_FLAGS="--vpc-connector=atlas-vpc-connector --vpc-egress=private-ranges-only"
fi

SERVICE_URL=$(gcloud run services describe "${SERVICE_NAME}" --region "${REGION}" --project "${PROJECT_ID}" --format 'value(status.url)' 2>/dev/null || echo "")

echo ""
echo "Step 2: Verifying deployment health..."
sleep 3
HEALTH_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "${SERVICE_URL}/api/health" || echo "000")
if [ "$HEALTH_STATUS" = "200" ]; then
  echo "  Health check passed (200 OK)"
else
  echo "  WARNING: Health check returned ${HEALTH_STATUS}. Check logs:"
  echo "    gcloud run services logs read ${SERVICE_NAME} --region ${REGION}"
fi

echo ""
echo "================================================"
echo "  Deployment complete!"
echo "  URL:   ${SERVICE_URL}"
echo "  Image: ${IMAGE}"
echo "================================================"
echo ""
echo "Rollback: gcloud run services update-traffic ${SERVICE_NAME} \\"
echo "          --to-revisions <previous-revision>=100 --region ${REGION}"
