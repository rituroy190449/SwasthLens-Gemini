# SwasthLens — Architectural Decisions & Trade-Off Log (`DECISIONS.md`)

## ADR-001: Multi-Agent Pipeline (`SequentialAgent` + Deterministic Math Tools) vs. Single-Prompt LLM Wrapper
- **Decision**: Decompose checkup decoding into a deterministic 4-stage pipeline: (1) PII-redacted multimodal extraction, (2) deterministic unit conversion, YoY `%` drift math, and urgent panic-threshold gating in code, (3) cross-biomarker clinical correlation with visible reasoning trace, and (4) culturally adapted nutrition + 1-page physician brief—paired with tool-grounded interactive lifestyle simulation.
- **Trade-Off**: Slightly more orchestration code than a single chat prompt, but eliminates LLM arithmetic errors on reference ranges/YoY deltas, guarantees 100% deterministic panic-value escalation, and surfaces an auditable step-by-step trace rather than black-box prose.

## ADR-002: Split Intra-India Region Routing (`asia-south2` Delhi Compute/Data + `asia-south1` Mumbai Vertex AI)
- **Decision**: Provision Cloud Run, Regional Firestore, Artifact Registry, and Secret Manager in `asia-south2` (Delhi NCR), while pointing `GOOGLE_CLOUD_LOCATION=asia-south1` (Mumbai) for Vertex AI Gemini Flash inference.
- **Why**: `asia-south2` natively hosts Cloud Run and Regional Firestore, keeping stored biomarker histories and container execution in Delhi. Routing Gemini Flash calls to `asia-south1` ensures full generative model availability while keeping all health prompt processing strictly inside India (~20 ms intra-country RTT) rather than falling back to the `global` endpoint where data residency is not guaranteed.

## ADR-003: Zero Raw PDF Retention (Ephemeral Memory Parsing + Structured Firestore Documents)
- **Decision**: Parse uploaded PDF bytes exclusively in volatile server memory, scrub patient identifiers (names, emails, phone numbers, MRNs/accession barcodes), and immediately discard the raw PDF buffers. Persist only compact (`< 8 KB`) normalized biomarker documents in Firestore.
- **Trade-Off**: Users cannot re-download their original raw PDF from SwasthLens later (they already hold the original lab email/file), in exchange for drastically lower privacy/breach exposure, $0.00 Cloud Storage spend, and tiny Firestore documents well inside the free tier.

## ADR-004: Flash-Class Gemini Default & Scale-to-Zero Cloud Run for the $5/Month Hard Cap
- **Decision**: Use Flash-class Gemini models (`gemini-4-hydrogen` / `gemini-2.5-flash`), Cloud Run `min-instances=0` (`max-instances=3`, CPU throttled outside requests), Firestore Native free tier, and an Artifact Registry 2-image cleanup policy—avoiding Cloud SQL, Vertex AI Agent Engine always-on runtimes, and managed vector indexes.
- **Why**: Always-on database or search instances exceed $5/month even at zero traffic. Our serverless scale-to-zero stack costs $0.00 at idle and ~$0.95–$1.70/month across 300 multi-page lab decodings and 1,200 follow-up simulation/chat turns.

## ADR-005: Hard Non-Diagnostic, Anti-Prescription & Anti-Injection Safety Guardrails
- **Decision**: Wrap untrusted PDF text and chat inputs in explicit XML delimiters, pre-screen with deterministic regex detectors for prompt-injection overrides and medication-prescription/dosage requests, enforce `store: false` on Gemini Interactions API calls, and suppress casual lifestyle experimentation whenever any biomarker crosses an urgent panic threshold.
- **Why**: Preventive-wellness agents must prepare patients for better physician conversations—never impersonate a prescribing clinician or obey adversarial instructions embedded inside uploaded documents.
