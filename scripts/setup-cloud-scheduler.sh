#!/bin/bash
# Set up Cloud Scheduler cron jobs for MasterAlp.
#
# Usage:
#   ./scripts/setup-cloud-scheduler.sh --env=<staging|prod> [--region=us-central1]
#
# Reads the CRON_SECRET and SERVICE_URL from Secret Manager + Cloud Run so we
# don't have to pass plaintext arguments around. Idempotent — safe to re-run.
#
# Job naming:
#   prod:    atlas-streak-reset, atlas-assessment-close, atlas-weekly-digest
#   staging: atlas-staging-streak-reset, atlas-staging-assessment-close,
#            atlas-staging-weekly-digest

set -euo pipefail

ENV=""
REGION="us-central1"

for arg in "$@"; do
  case "$arg" in
    --env=*)    ENV="${arg#*=}" ;;
    --region=*) REGION="${arg#*=}" ;;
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

if [ "$ENV" != "prod" ] && [ "$ENV" != "staging" ]; then
  echo "Error: --env must be 'prod' or 'staging' (got: '$ENV')" >&2
  exit 1
fi

if [ "$ENV" = "prod" ]; then
  SERVICE_NAME="atlas"
  JOB_PREFIX="atlas"
  CRON_SECRET_NAME="atlas-cron-secret"
else
  SERVICE_NAME="atlas-staging"
  JOB_PREFIX="atlas-staging"
  CRON_SECRET_NAME="atlas-staging-cron-secret"
fi

echo "==> Resolving Cloud Run URL for ${SERVICE_NAME}"
SERVICE_URL=$(gcloud run services describe "${SERVICE_NAME}" \
  --region="${REGION}" --format='value(status.url)')
SERVICE_URL=${SERVICE_URL%/}
echo "    URL: ${SERVICE_URL}"

echo ""
echo "==> Loading CRON_SECRET from Secret Manager (${CRON_SECRET_NAME})"
CRON_SECRET=$(gcloud secrets versions access latest --secret="${CRON_SECRET_NAME}")

echo ""
echo "Setting up Cloud Scheduler jobs for ${ENV}..."
echo "  Service URL: ${SERVICE_URL}"
echo "  Region:      ${REGION}"
echo "  Job prefix:  ${JOB_PREFIX}-*"
echo ""

create_or_update_job() {
  local name="$1"
  local schedule="$2"
  local endpoint="$3"
  local description="$4"

  echo "Configuring: ${name} (${schedule})"

  if gcloud scheduler jobs describe "$name" --location="$REGION" &>/dev/null; then
    gcloud scheduler jobs update http "$name" \
      --location="$REGION" \
      --schedule="$schedule" \
      --uri="${SERVICE_URL}${endpoint}" \
      --http-method=POST \
      --headers="Authorization=Bearer ${CRON_SECRET},Content-Type=application/json" \
      --description="$description" \
      --attempt-deadline=120s \
      --quiet
    echo "  Updated existing job"
  else
    gcloud scheduler jobs create http "$name" \
      --location="$REGION" \
      --schedule="$schedule" \
      --uri="${SERVICE_URL}${endpoint}" \
      --http-method=POST \
      --headers="Authorization=Bearer ${CRON_SECRET},Content-Type=application/json" \
      --description="$description" \
      --attempt-deadline=120s \
      --quiet
    echo "  Created new job"
  fi
}

# Schedules originally mirrored vercel.json. Vercel will be retired in Phase 4;
# Cloud Scheduler is the single source of truth from then on.

create_or_update_job \
  "${JOB_PREFIX}-assessment-close" \
  "0 0 * * *" \
  "/api/cron/assessment-close" \
  "[${ENV}] Close expired assessments and auto-submit in-progress attempts (daily at midnight UTC)"

create_or_update_job \
  "${JOB_PREFIX}-streak-reset" \
  "0 6 * * *" \
  "/api/cron/streak-reset" \
  "[${ENV}] Reset broken study streaks (daily at 6am UTC)"

create_or_update_job \
  "${JOB_PREFIX}-weekly-digest" \
  "0 14 * * 0" \
  "/api/cron/weekly-digest" \
  "[${ENV}] Send weekly progress digest emails to active students (Sunday 2pm UTC)"

echo ""
echo "All Cloud Scheduler jobs configured for ${ENV}."
echo ""
echo "Verify with: gcloud scheduler jobs list --location=${REGION} --filter='name:${JOB_PREFIX}-'"
echo "Test a job:  gcloud scheduler jobs run ${JOB_PREFIX}-streak-reset --location=${REGION}"
