#!/bin/bash
# Set up Cloud Scheduler cron jobs for MasterAlp
# Prerequisites: gcloud CLI authenticated, Cloud Scheduler API enabled
# Usage: ./scripts/setup-cloud-scheduler.sh SERVICE_URL CRON_SECRET [REGION]

set -euo pipefail

SERVICE_URL=${1:-""}
CRON_SECRET=${2:-""}
REGION=${3:-us-central1}

if [ -z "$SERVICE_URL" ] || [ -z "$CRON_SECRET" ]; then
  echo "Usage: ./scripts/setup-cloud-scheduler.sh <SERVICE_URL> <CRON_SECRET> [REGION]"
  echo ""
  echo "  SERVICE_URL  - Your Cloud Run service URL (e.g. https://masteralp-xxxxx.run.app)"
  echo "  CRON_SECRET  - The CRON_SECRET env var value for authenticating cron requests"
  echo "  REGION       - GCP region (default: us-central1)"
  exit 1
fi

SERVICE_URL=${SERVICE_URL%/}

echo "Setting up Cloud Scheduler jobs for MasterAlp..."
echo "  Service URL: ${SERVICE_URL}"
echo "  Region: ${REGION}"
echo ""

create_or_update_job() {
  local name=$1
  local schedule=$2
  local endpoint=$3
  local description=$4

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

# Schedules mirror vercel.json so behavior doesn't change during the Vercel →
# Cloud Run cutover. Adjust here if you want a different cadence.

create_or_update_job \
  "masteralp-assessment-close" \
  "0 0 * * *" \
  "/api/cron/assessment-close" \
  "Close expired assessments and auto-submit in-progress attempts (daily at midnight UTC)"

create_or_update_job \
  "masteralp-streak-reset" \
  "0 6 * * *" \
  "/api/cron/streak-reset" \
  "Reset broken study streaks (daily at 6am UTC)"

create_or_update_job \
  "masteralp-weekly-digest" \
  "0 14 * * 0" \
  "/api/cron/weekly-digest" \
  "Send weekly progress digest emails to active students (Sunday 2pm UTC)"

echo ""
echo "All Cloud Scheduler jobs configured."
echo ""
echo "Verify with: gcloud scheduler jobs list --location=${REGION}"
echo "Test a job:  gcloud scheduler jobs run masteralp-streak-reset --location=${REGION}"
