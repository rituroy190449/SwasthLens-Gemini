# SwasthLens — Autonomous Preventive-Wellness & Lab Intelligence Agent

SwasthLens decodes dense, multi-page annual corporate diagnostic blood test PDFs into transparent cross-biomarker reasoning traces, year-over-year health drift alerts, culturally adaptable regional nutrition swaps, an interactive 12-week lifestyle simulator, and a concise **One-Page Doctor Consultation Brief**—built with strict non-diagnostic safety guardrails and a hard **$5.00/month** Google Cloud budget cap.

---

## 1. Architecture Overview

- **Live Full-Stack Web Console (Port 3000)**: React 19 + Tailwind CSS v4 clinical UI served by an Express + `@google/genai` server (`server.ts`) running a 4-stage sequential Gemini Flash (`gemini-4-hydrogen`) Interactions API pipeline (`store: false`) plus Firebase Authentication and Cloud Firestore (`geminisprint26del-4653` in `asia-south2`).
- **Google Agent Development Kit (`python_adk/`)**: Production Python `google-adk` multi-agent service (`SequentialAgent` + `LlmAgent` sub-agents + deterministic Python tools) packaged for scale-to-zero Cloud Run deployment in `asia-south2` (Delhi NCR) routing Gemini Flash inference to `asia-south1` (Mumbai) for full India data residency.
- **Zero-PDF Privacy Architecture**: Raw uploaded PDFs are validated (`%PDF-` magic header, $\le 10\text{ MB}$), parsed transiently in volatile memory, scrubbed of PII (names, phone numbers, emails, accession IDs), and discarded immediately. Only compact structured biomarker records are persisted in Firestore under hardened owner-only security rules (`firestore.rules`).

---

## 2. Running Locally

### A. Full-Stack Web Application (Live AI Studio Workspace)

```bash
npm install
cp .env.example .env
# Populate GEMINI_API_KEY, VITE_GOOGLE_MAPS_API_KEY, and VITE_FIREBASE_* in .env
npm run dev
# Open http://localhost:3000
```

### B. Python Google ADK Multi-Agent Service (`python_adk/`)

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r python_adk/requirements.txt

export GOOGLE_CLOUD_PROJECT="geminisprint26del-4653"
export GOOGLE_CLOUD_LOCATION="asia-south1"
export GOOGLE_GENAI_USE_VERTEXAI="TRUE"

# Launch the interactive ADK Dev UI on http://localhost:8000
adk web ./python_adk/swasthlens_agent
```

---

## 3. Automated Testing & 18-Case Safety / Prompt-Injection Eval Suite

```bash
# Lint hardened Firestore Security Rules
npx eslint firestore.rules

# Run Dirty-Dozen Firestore Security Rule tests + 18-case Clinical & Prompt-Injection Eval Suite
npx --yes tsx --test firestore.rules.test.ts src/lib/clinicalAgent.eval.test.ts

# Type-check & build production bundle
npm run lint && npm run build
```

---

## 4. Google Cloud Bootstrap, Deployment & Operations (`geminisprint26del-4653`)

### Phase 2 — Bootstrap Infrastructure (`asia-south2` + $5 Budget Cap)

```bash
chmod +x infra/setup.sh infra/monitoring_alerts.sh infra/teardown.sh
./infra/setup.sh
```

Provisions APIs, dedicated least-privilege `swasthlens-run-sa` service account, regional Artifact Registry (`asia-south2`) with a 2-image cleanup policy, regional Firestore (`asia-south2`), Secret Manager config secret, and a **$5.00 USD** Billing Budget with alerts at **50% ($2.50)**, **90% ($4.50)**, and **100% ($5.00)**.

### Phase 5 — Deploy to Cloud Run (`asia-south2`)

**Option A — Deploy Python ADK Service via Cloud Build CI/CD:**

```bash
gcloud builds submit --config=cloudbuild.yaml --project=geminisprint26del-4653
```

**Option B — Direct `adk deploy cloud_run` CLI:**

```bash
adk deploy cloud_run \
  --project=geminisprint26del-4653 \
  --region=asia-south2 \
  --service-name=swasthlens-agent \
  ./python_adk/swasthlens_agent
```

**Verify Live Cloud Run Endpoint:**

```bash
SERVICE_URL="$(gcloud run services describe swasthlens-agent \
  --region=asia-south2 \
  --project=geminisprint26del-4653 \
  --format='value(status.url)')"
echo "Public Cloud Run URL: ${SERVICE_URL}"
curl -fsS "${SERVICE_URL}/list-apps"
```

### Phase 6 — Monitoring Alerts & Safe Teardown

```bash
# Note: gcloud alpha monitoring commands are in Preview/Alpha CLI surface
./infra/monitoring_alerts.sh

# Tear down all provisioned cloud resources (requires interactive confirmation)
./infra/teardown.sh
```

---

## 5. Monthly Cost Estimate ($5.00 USD Hard Limit)

| Service | Region | Configuration | Estimated Monthly Spend |
| :--- | :--- | :--- | :--- |
| Cloud Run | `asia-south2` | `min-instances=0`, `max-instances=3`, 1 vCPU, 512 MiB | **$0.00** (within free tier) |
| Cloud Firestore | `asia-south2` | Compact structured biomarker records only (< 8 KB/doc) | **$0.00** (within 1 GiB & 50k reads/day free tier) |
| Firebase Auth | Global | Google Sign-In | **$0.00** (< 50k MAU free tier) |
| Vertex AI / Gemini Flash | `asia-south1` | `gemini-2.5-flash` (~300 multi-page reports + 1,200 Q&A turns) | **~$0.95 – $1.65** |
| Artifact Registry & Secrets | `asia-south2` | 2-image cleanup policy (< 0.5 GB), 1 secret | **$0.00 – $0.05** |
| **Estimated Total** | | **Alert thresholds at 50% / 90% / 100% of $5.00** | **~$0.95 – $1.70 / month** |

---

## 6. Demo Walkthrough

1. **Analyzer View**: Review the pre-loaded 2-Year Corporate Checkup (2025 vs. 2026) or upload 1–3 diagnostic blood test PDFs alongside your regional cuisine, dietary pattern, daily desk hours, sleep, and symptoms. Inspect the 4-stage **Transparent Clinical Reasoning Trace** and 6-axis **Physiological System Calibration Radar**.
2. **Drift History View**: Examine year-over-year percentage drift bars (catching silent shifts like B12 dropping `-25.7%` to `214 pg/mL` just above the `211` cutoff, or triglycerides rising `+31.8%`) and save redacted snapshots to Cloud Firestore.
3. **Simulator View**: Adjust uninterrupted desk hours, post-meal walking minutes, sleep, refined starch reduction, and global cuisine profile (`South Asian`, `Mediterranean`, `East Asian`, `Latin American`, `Middle Eastern`, `Western Plant-Forward`) to inspect 12-week directional response bands and chat with the guarded wellness agent.
4. **Consult Brief View**: Print or copy the concise **One-Page Doctor Consultation Brief** containing flagged markers, symptom context, and 5 prioritized physician questions.
