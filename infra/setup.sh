#!/usr/bin/env bash
# ==============================================================================
# SwasthLens — Phase 2 Idempotent Google Cloud Bootstrap Script (infra/setup.sh)
# Target Project: geminisprint26del-4653
# Compute & Data Region: asia-south2 (Delhi NCR)
# Vertex AI Gemini Inference Region: asia-south1 (Mumbai — nearest in-country Gemini endpoint)
# Monthly Hard Budget Cap: $5.00 USD (Alerts at 50%, 90%, 100%)
# ==============================================================================
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-geminisprint26del-4653}"
REGION="${REGION:-asia-south2}"
VERTEX_LOCATION="${VERTEX_LOCATION:-asia-south1}"
FIRESTORE_DB_ID="${FIRESTORE_DB_ID:-swasthlens-db}"
AR_REPO="${AR_REPO:-swasthlens-repo}"
SA_NAME="${SA_NAME:-swasthlens-run-sa}"
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
SECRET_NAME="${SECRET_NAME:-swasthlens-app-config}"
BUDGET_DISPLAY_NAME="${BUDGET_DISPLAY_NAME:-swasthlens-5usd-monthly-cap}"

echo "==> [1/8] Configuring active GCP project and default Cloud Run region..."
# Point gcloud CLI to the target project
gcloud config set project "${PROJECT_ID}"
# Set default Cloud Run region to Delhi NCR (asia-south2)
gcloud config set run/region "${REGION}"

echo "==> [2/8] Enabling required Google Cloud APIs (idempotent)..."
# Enable Cloud Run, Vertex AI, Firestore, Artifact Registry, Cloud Build, Secret Manager, Logging, Monitoring, and Billing Budgets
gcloud services enable \
  run.googleapis.com \
  aiplatform.googleapis.com \
  firestore.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  secretmanager.googleapis.com \
  logging.googleapis.com \
  monitoring.googleapis.com \
  billingbudgets.googleapis.com \
  --project="${PROJECT_ID}"

echo "==> [3/8] Creating dedicated least-privilege runtime service account..."
# Create runtime service account only if it does not already exist (never use default compute SA)
if ! gcloud iam service-accounts describe "${SA_EMAIL}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud iam service-accounts create "${SA_NAME}" \
    --display-name="SwasthLens Cloud Run Runtime SA" \
    --description="Least-privilege runtime identity for SwasthLens ADK agent on Cloud Run" \
    --project="${PROJECT_ID}"
fi

echo "==> [4/8] Binding least-privilege IAM roles to ${SA_EMAIL}..."
# Allow invoking Gemini Flash models on Vertex AI
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/aiplatform.user" \
  --condition=None \
  --quiet >/dev/null

# Allow reading/writing structured biomarker panels in Firestore (zero raw PDF storage)
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/datastore.user" \
  --condition=None \
  --quiet >/dev/null

# Allow writing structured operational logs to Cloud Logging
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/logging.logWriter" \
  --condition=None \
  --quiet >/dev/null

echo "==> [5/8] Provisioning Artifact Registry repository in ${REGION} with 2-image cleanup policy..."
# Create Docker Artifact Registry in asia-south2 if missing
if ! gcloud artifacts repositories describe "${AR_REPO}" --location="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud artifacts repositories create "${AR_REPO}" \
    --repository-format=docker \
    --location="${REGION}" \
    --description="SwasthLens Cloud Run container images" \
    --project="${PROJECT_ID}"
fi

# Apply cleanup policy keeping only the 2 newest tags to stay under the 0.5 GB free tier
CLEANUP_JSON="$(mktemp)"
cat > "${CLEANUP_JSON}" <<'EOF'
[
  {
    "name": "keep-latest-two",
    "action": {"type": "Keep"},
    "mostRecentVersions": {"keepCount": 2}
  },
  {
    "name": "delete-older-untagged",
    "action": {"type": "Delete"},
    "condition": {"tagState": "ANY", "olderThan": "604800s"}
  }
]
EOF
gcloud artifacts repositories set-cleanup-policies "${AR_REPO}" \
  --location="${REGION}" \
  --project="${PROJECT_ID}" \
  --policy="${CLEANUP_JSON}" \
  --no-dry-run >/dev/null
rm -f "${CLEANUP_JSON}"

echo "==> [6/8] Provisioning Regional Firestore database in ${REGION} (Delhi NCR)..."
# Create regional Firestore Native database in asia-south2 if not already present
if ! gcloud firestore databases describe --database="${FIRESTORE_DB_ID}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud firestore databases create \
    --database="${FIRESTORE_DB_ID}" \
    --location="${REGION}" \
    --type=firestore-native \
    --project="${PROJECT_ID}"
fi

echo "==> [7/8] Creating Secret Manager secret and binding secretAccessor solely to that secret..."
# Create secret container with automatic regional replication if missing
if ! gcloud secrets describe "${SECRET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud secrets create "${SECRET_NAME}" \
    --replication-policy="user-managed" \
    --locations="${REGION}" \
    --project="${PROJECT_ID}"
  printf '{"vertex_location":"%s","firestore_db":"%s","max_pdf_mb":10}' "${VERTEX_LOCATION}" "${FIRESTORE_DB_ID}" | \
    gcloud secrets versions add "${SECRET_NAME}" --data-file=- --project="${PROJECT_ID}"
fi

# Grant secretAccessor on this specific secret (not project-wide)
gcloud secrets add-iam-policy-binding "${SECRET_NAME}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/secretmanager.secretAccessor" \
  --project="${PROJECT_ID}" >/dev/null

echo "==> [8/8] Configuring $5.00 USD Monthly Budget Alert (50%, 90%, 100% thresholds)..."
# Look up linked Billing Account ID automatically
BILLING_ACCOUNT="$(gcloud billing projects describe "${PROJECT_ID}" --format='value(billingAccountName)' | sed 's|billingAccounts/||')"
if [[ -n "${BILLING_ACCOUNT}" ]]; then
  EXISTING_BUDGET="$(gcloud billing budgets list \
    --billing-account="${BILLING_ACCOUNT}" \
    --filter="displayName=${BUDGET_DISPLAY_NAME}" \
    --format="value(name)" | head -n 1)"
  if [[ -z "${EXISTING_BUDGET}" ]]; then
    gcloud billing budgets create \
      --billing-account="${BILLING_ACCOUNT}" \
      --display-name="${BUDGET_DISPLAY_NAME}" \
      --budget-amount=5.00USD \
      --filter-projects="projects/${PROJECT_ID}" \
      --threshold-rule=percent=0.5,basis=CURRENT_SPEND \
      --threshold-rule=percent=0.9,basis=CURRENT_SPEND \
      --threshold-rule=percent=1.0,basis=CURRENT_SPEND
  else
    echo "Budget ${BUDGET_DISPLAY_NAME} already exists (${EXISTING_BUDGET}); skipping duplicate creation."
  fi
else
  echo "WARNING: No billing account returned for ${PROJECT_ID}; attach billing before creating budget rules."
fi

echo "SwasthLens infrastructure bootstrap complete for ${PROJECT_ID} (${REGION}, Vertex AI: ${VERTEX_LOCATION})."
