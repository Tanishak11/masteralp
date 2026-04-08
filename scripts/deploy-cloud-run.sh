#!/bin/bash
# Deploy Atlas to Google Cloud Run
# Prerequisites: gcloud CLI authenticated, project set, Secret Manager secrets created
# Usage: ./scripts/deploy-cloud-run.sh [PROJECT_ID] [REGION]
#
# Required secrets in Secret Manager:
#   atlas-database-url, atlas-direct-url, atlas-nextauth-secret,
#   atlas-nextauth-url, atlas-cron-secret
# Optional secrets:
#   atlas-openai-api-key, atlas-anthropic-api-key, atlas-gemini-api-key,
#   atlas-sendgrid-api-key, atlas-resend-api-key

set -euo pipefail

PROJECT_ID=${1:-$(gcloud config get-value project 2>/dev/null)}
REGION=${2:-us-central1}
SERVICE_NAME="atlas"
IMAGE="gcr.io/${PROJECT_ID}/${SERVICE_NAME}"

if [ -z "$PROJECT_ID" ]; then
  echo "Error: PROJECT_ID not provided and not set in gcloud config"
  exit 1
fi

echo "================================================"
echo "  Deploying Atlas to Cloud Run"
echo "  Project:  ${PROJECT_ID}"
echo "  Region:   ${REGION}"
echo "  Service:  ${SERVICE_NAME}"
echo "================================================"

echo ""
echo "Step 1: Building and pushing container image..."
gcloud builds submit --tag "${IMAGE}" .

echo ""
echo "Step 2: Running database migrations..."
gcloud run jobs execute atlas-migrate --region "${REGION}" --wait 2>/dev/null || \
  echo "  (Skipped: atlas-migrate job not found. Run migrations manually if needed.)"

echo ""
echo "Step 3: Deploying to Cloud Run..."
gcloud run deploy "${SERVICE_NAME}" \
  --image "${IMAGE}" \
  --region "${REGION}" \
  --platform managed \
  --allow-unauthenticated \
  --port 3000 \
  --memory 1Gi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 10 \
  --set-env-vars "\
NODE_ENV=production,\
STORAGE_PROVIDER=local,\
EMAIL_PROVIDER=console,\
LOG_LEVEL=info" \
  --set-secrets "\
DATABASE_URL=atlas-database-url:latest,\
DIRECT_URL=atlas-direct-url:latest,\
NEXTAUTH_SECRET=atlas-nextauth-secret:latest,\
NEXTAUTH_URL=atlas-nextauth-url:latest,\
CRON_SECRET=atlas-cron-secret:latest,\
OPENAI_API_KEY=atlas-openai-api-key:latest,\
ANTHROPIC_API_KEY=atlas-anthropic-api-key:latest,\
GEMINI_API_KEY=atlas-gemini-api-key:latest"

SERVICE_URL=$(gcloud run services describe "${SERVICE_NAME}" --region "${REGION}" --format 'value(status.url)')

echo ""
echo "Step 4: Verifying deployment health..."
HEALTH_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "${SERVICE_URL}/api/health" || echo "000")
if [ "$HEALTH_STATUS" = "200" ]; then
  echo "  Health check passed (200 OK)"
else
  echo "  WARNING: Health check returned ${HEALTH_STATUS}. Check logs: gcloud run logs read ${SERVICE_NAME} --region ${REGION}"
fi

echo ""
echo "================================================"
echo "  Deployment complete!"
echo "  URL: ${SERVICE_URL}"
echo "================================================"
echo ""
echo "Next steps:"
echo "  - Set up Cloud Scheduler for cron jobs (see below)"
echo "  - Verify all features at ${SERVICE_URL}"
echo ""
echo "Cloud Scheduler setup (run once):"
echo "  gcloud scheduler jobs create http atlas-assessment-close \\"
echo "    --location=${REGION} \\"
echo "    --schedule='*/5 * * * *' \\"
echo "    --uri='${SERVICE_URL}/api/cron/assessment-close' \\"
echo "    --http-method=POST \\"
echo "    --headers='Authorization=Bearer \$(gcloud secrets versions access latest --secret=atlas-cron-secret)'"
echo ""
echo "  gcloud scheduler jobs create http atlas-streak-reset \\"
echo "    --location=${REGION} \\"
echo "    --schedule='0 0 * * *' \\"
echo "    --uri='${SERVICE_URL}/api/cron/streak-reset' \\"
echo "    --http-method=POST \\"
echo "    --headers='Authorization=Bearer \$(gcloud secrets versions access latest --secret=atlas-cron-secret)'"
echo ""
echo "  gcloud scheduler jobs create http atlas-weekly-digest \\"
echo "    --location=${REGION} \\"
echo "    --schedule='0 9 * * 1' \\"
echo "    --uri='${SERVICE_URL}/api/cron/weekly-digest' \\"
echo "    --http-method=POST \\"
echo "    --headers='Authorization=Bearer \$(gcloud secrets versions access latest --secret=atlas-cron-secret)'"
echo ""
echo "Cloud Armor WAF setup (recommended for production):"
echo ""
echo "  # Create security policy"
echo "  gcloud compute security-policies create atlas-waf \\"
echo "    --description='Atlas WAF policy'"
echo ""
echo "  # Rate limit API endpoints (100 req/min per IP)"
echo "  gcloud compute security-policies rules create 1000 \\"
echo "    --security-policy=atlas-waf \\"
echo "    --expression='request.path.matches(\"/api/.*\")' \\"
echo "    --action=throttle \\"
echo "    --rate-limit-threshold-count=100 \\"
echo "    --rate-limit-threshold-interval-sec=60 \\"
echo "    --conform-action=allow \\"
echo "    --exceed-action=deny-429"
echo ""
echo "  # Block common attack patterns (SQLi, XSS)"
echo "  gcloud compute security-policies rules create 2000 \\"
echo "    --security-policy=atlas-waf \\"
echo "    --expression='evaluatePreconfiguredExpr(\"sqli-v33-stable\") || evaluatePreconfiguredExpr(\"xss-v33-stable\")' \\"
echo "    --action=deny-403"
echo ""
echo "  # Attach to Cloud Run backend service"
echo "  gcloud compute backend-services update \${BACKEND_SVC} \\"
echo "    --security-policy=atlas-waf --global"
