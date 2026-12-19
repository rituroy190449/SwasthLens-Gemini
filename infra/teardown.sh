#!/usr/bin/env bash
# ==============================================================================
# SwasthLens — Phase 6 Safe Teardown Script (infra/teardown.sh)
# Require explicit human confirmation before deleting Cloud Run, Artifact Registry,
# Secrets, Alert Policies, and Firestore resources in geminisprint26del-4653.
# ==============================================================================
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-geminisprint26del-4653}"
REGION="${REGION:-asia-south2}"
SERVICE_NAME="${SERVICE_NAME:-swasthlens-agent}"
AR_REPO="${AR_REPO:-swasthlens-repo}"
SA_NAME="${SA_NAME:-swasthlens-run-sa}"
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
SECRET_NAME="${SECRET_NAME:-swasthlens-app-config}"
FIRESTORE_DB_ID="${FIRESTORE_DB_ID:-swasthlens-db}"

echo "WARNING: This will tear down SwasthLens resources in project '${PROJECT_ID}' (${REGION})."
read -r -p "Type 'DELETE-${PROJECT_ID}' to confirm irreversible teardown: " CONFIRM
if [[ "${CONFIRM}" != "DELETE-${PROJECT_ID}" ]]; then
  echo "Confirmation did not match. Aborting teardown."
  exit 1
fi

# Delete Cloud Run service if deployed
if gcloud run services describe "${SERVICE_NAME}" --region="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud run services delete "${SERVICE_NAME}" --region="${REGION}" --project="${PROJECT_ID}" --quiet
fi

# Delete Artifact Registry Docker repository
if gcloud artifacts repositories describe "${AR_REPO}" --location="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud artifacts repositories delete "${AR_REPO}" --location="${REGION}" --project="${PROJECT_ID}" --quiet
fi

# Delete Secret Manager secret
if gcloud secrets describe "${SECRET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud secrets delete "${SECRET_NAME}" --project="${PROJECT_ID}" --quiet
fi

# Delete dedicated Firestore database if desired
if gcloud firestore databases describe --database="${FIRESTORE_DB_ID}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud firestore databases delete --database="${FIRESTORE_DB_ID}" --project="${PROJECT_ID}" --quiet
fi

# Remove IAM bindings and delete runtime service account
for ROLE in roles/aiplatform.user roles/datastore.user roles/logging.logWriter; do
  gcloud projects remove-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="${ROLE}" \
    --condition=None \
    --quiet >/dev/null 2>&1 || true
done

if gcloud iam service-accounts describe "${SA_EMAIL}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud iam service-accounts delete "${SA_EMAIL}" --project="${PROJECT_ID}" --quiet
fi

echo "Teardown completed for SwasthLens in ${PROJECT_ID}."
