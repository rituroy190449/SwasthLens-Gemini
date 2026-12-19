#!/usr/bin/env bash
# ==============================================================================
# SwasthLens — Phase 6 Cloud Monitoring Alert Policy Bootstrap (infra/monitoring_alerts.sh)
# Creates free-tier Cloud Monitoring alert policy for Cloud Run 5xx error spikes.
# ==============================================================================
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-geminisprint26del-4653}"
SERVICE_NAME="${SERVICE_NAME:-swasthlens-agent}"
ALERT_EMAIL="${ALERT_EMAIL:-devstar4653@gcplab.me}"

echo "==> Creating email notification channel for ${ALERT_EMAIL}..."
CHANNEL_ID="$(gcloud alpha monitoring channels list \
  --project="${PROJECT_ID}" \
  --filter="labels.email_address=\"${ALERT_EMAIL}\"" \
  --format="value(name)" | head -n 1)"

if [[ -z "${CHANNEL_ID}" ]]; then
  CHANNEL_ID="$(gcloud alpha monitoring channels create \
    --project="${PROJECT_ID}" \
    --display-name="SwasthLens Ops Email" \
    --type=email \
    --channel-labels="email_address=${ALERT_EMAIL}" \
    --format="value(name)")"
fi

POLICY_FILE="$(mktemp)"
cat > "${POLICY_FILE}" <<EOF
{
  "displayName": "SwasthLens Cloud Run 5xx Error Spike",
  "combiner": "OR",
  "notificationChannels": ["${CHANNEL_ID}"],
  "conditions": [
    {
      "displayName": "Cloud Run 5xx responses > 3 in 5 minutes",
      "conditionThreshold": {
        "filter": "resource.type = \"cloud_run_revision\" AND resource.labels.service_name = \"${SERVICE_NAME}\" AND metric.type = \"run.googleapis.com/request_count\" AND metric.labels.response_code_class = \"5xx\"",
        "aggregations": [
          {
            "alignmentPeriod": "300s",
            "perSeriesAligner": "ALIGN_SUM"
          }
        ],
        "comparison": "COMPARISON_GT",
        "thresholdValue": 3,
        "duration": "0s"
      }
    }
  ]
}
EOF

echo "==> Applying Cloud Monitoring 5xx alert policy for ${SERVICE_NAME}..."
gcloud alpha monitoring policies create \
  --project="${PROJECT_ID}" \
  --policy-from-file="${POLICY_FILE}"
rm -f "${POLICY_FILE}"

echo "Monitoring alert policy configured for ${SERVICE_NAME} in ${PROJECT_ID}."
