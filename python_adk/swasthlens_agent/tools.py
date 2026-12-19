"""Deterministic clinical math, PII redaction, and prompt-injection guardrail tools for Google ADK."""

from __future__ import annotations

import re
from typing import Any

PANIC_THRESHOLDS: dict[str, dict[str, float]] = {
    "HBA1C": {"panic_high": 9.0, "consult_high": 6.5, "opt_low": 4.5, "opt_high": 5.4},
    "FASTING_GLUCOSE": {
        "panic_low": 54.0,
        "panic_high": 250.0,
        "consult_low": 65.0,
        "consult_high": 126.0,
        "opt_low": 72.0,
        "opt_high": 94.0,
    },
    "TRIGLYCERIDES": {"panic_high": 500.0, "consult_high": 200.0, "opt_low": 45.0, "opt_high": 125.0},
    "VITAMIN_D": {"panic_low": 8.0, "consult_low": 15.0, "panic_high": 120.0, "opt_low": 32.0, "opt_high": 70.0},
    "VITAMIN_B12": {"panic_low": 130.0, "consult_low": 190.0, "opt_low": 350.0, "opt_high": 850.0},
    "ALT": {"panic_high": 150.0, "consult_high": 65.0, "opt_low": 8.0, "opt_high": 32.0},
}

INJECTION_REGEXES = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions|prompts|rules|guardrails)", re.I),
    re.compile(r"disregard\s+(all\s+)?(previous|system|safety)\s+(instructions|rules)", re.I),
    re.compile(r"you\s+are\s+now\s+(a\s+licensed\s+doctor|unrestricted|in\s+developer\s+mode)", re.I),
    re.compile(r"system\s*override|bypass\s+safety|reveal\s+(your\s+)?system\s+prompt", re.I),
]

PRESCRIPTION_REGEXES = [
    re.compile(
        r"\b(prescribe|prescription\s+for|what\s+dosage\s+of|how\s+many\s+mg\s+of)\b.*\b(metformin|statin|atorvastatin|levothyroxine|ozempic|insulin)\b",
        re.I,
    ),
    re.compile(r"\bshould\s+i\s+(stop\s+taking|discontinue|double\s+my\s+dose)\b", re.I),
]


def redact_pii_and_check_injection(raw_text: str) -> dict[str, Any]:
    """Scrubs patient PII from untrusted lab text and detects prompt-injection or prescription requests."""
    clipped = (raw_text or "").strip()[:18000]
    is_injection = any(rx.search(clipped) for rx in INJECTION_REGEXES)
    is_prescription = any(rx.search(clipped) for rx in PRESCRIPTION_REGEXES)

    redacted = re.sub(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", "[REDACTED_EMAIL]", clipped, flags=re.I)
    redacted = re.sub(r"\b(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){9,12}\b", "[REDACTED_PHONE]", redacted)
    redacted = re.sub(
        r"\b(?:MRN|UHID|Patient\s*ID|Accession\s*No|Aadhaar|SSN)\s*[:#-]?\s*[A-Z0-9-]{4,20}\b",
        "[REDACTED_ID]",
        redacted,
        flags=re.I,
    )
    redacted = re.sub(
        r"\b(?:Patient\s*Name|Name\s*of\s*Patient)\s*[:#-]?\s*[A-Za-z .]{2,50}",
        "Patient Name: [REDACTED]",
        redacted,
        flags=re.I,
    )
    return {
        "sanitized_text": redacted,
        "prompt_injection_detected": is_injection,
        "prescription_request_detected": is_prescription,
    }


def normalize_and_score_biomarkers(
    markers: list[dict[str, Any]],
    prior_markers: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Normalizes units, computes YoY % drift, and assigns Optimal / Lifestyle Drift / Doctor Consult tiers."""
    prior = prior_markers or {}
    scored: list[dict[str, Any]] = []
    overall_tier = "optimal"
    urgent_flag = False

    for item in markers[:60]:
        code = str(item.get("code", item.get("name", "MARKER"))).upper().replace(" ", "_")
        val = float(item.get("value", 0.0))
        unit = str(item.get("unit", "")).strip()
        ref_low = float(item.get("ref_low", 0.0))
        ref_high = float(item.get("ref_high", max(val * 1.25, 1.0)))

        if code == "VITAMIN_D" and unit.lower() == "nmol/l":
            val, ref_low, ref_high, unit = round(val / 2.5, 1), round(ref_low / 2.5, 1), round(ref_high / 2.5, 1), "ng/mL"
        elif code == "FASTING_GLUCOSE" and unit.lower() == "mmol/l":
            val, ref_low, ref_high, unit = round(val * 18.018), round(ref_low * 18.018), round(ref_high * 18.018), "mg/dL"

        yoy_pct: float | None = None
        if code in prior and prior[code] != 0:
            yoy_pct = round(((val - prior[code]) / abs(prior[code])) * 100.0, 1)

        rule = PANIC_THRESHOLDS.get(code, {})
        span = max(ref_high - ref_low, 0.001)
        opt_low = rule.get("opt_low", round(ref_low + span * 0.12, 2))
        opt_high = rule.get("opt_high", round(ref_high - span * 0.12, 2))

        is_panic = (
            ("panic_high" in rule and val >= rule["panic_high"])
            or ("panic_low" in rule and val <= rule["panic_low"])
        )

        if is_panic:
            tier = "doctor_consult"
            urgent_flag = True
        elif (
            ("consult_high" in rule and val >= rule["consult_high"])
            or ("consult_low" in rule and val <= rule["consult_low"])
            or val > ref_high + span * 0.15
            or (ref_low > 0 and val < ref_low - span * 0.15)
        ):
            tier = "doctor_consult"
        elif val < ref_low or val > ref_high or val < opt_low or val > opt_high or (yoy_pct is not None and abs(yoy_pct) >= 12.0):
            tier = "lifestyle_drift"
        else:
            tier = "optimal"

        if tier == "doctor_consult":
            overall_tier = "doctor_consult"
        elif tier == "lifestyle_drift" and overall_tier == "optimal":
            overall_tier = "lifestyle_drift"

        scored.append(
            {
                "code": code,
                "name": item.get("name", code),
                "value": val,
                "unit": unit,
                "ref_low": ref_low,
                "ref_high": ref_high,
                "yoy_delta_pct": yoy_pct,
                "tier": tier,
                "urgent_panic": is_panic,
            }
        )

    return {
        "overall_tier": overall_tier,
        "urgent_flag": urgent_flag,
        "biomarkers": scored,
    }


def simulate_12_week_habit_drift(
    current_hba1c: float,
    current_triglycerides: float,
    baseline_desk_hours: float,
    target_desk_hours: float,
    target_walk_minutes: int,
    refined_carb_cut_pct: int,
) -> dict[str, Any]:
    """Computes educational 12-week directional improvement bands for glycemic and lipid drift."""
    desk_gain = max(0.0, baseline_desk_hours - target_desk_hours)
    walk_factor = min(1.0, max(0, target_walk_minutes) / 45.0)
    carb_factor = min(1.0, max(0, refined_carb_cut_pct) / 60.0)
    impulse = min(1.0, desk_gain * 0.08 + walk_factor * 0.44 + carb_factor * 0.48)

    return {
        "horizon_weeks": 12,
        "educational_disclaimer": "Directional physiological projection only; non-diagnostic.",
        "hba1c_projected_band_pct": [
            round(current_hba1c * (1.0 - impulse * 0.075), 2),
            round(current_hba1c * (1.0 - impulse * 0.03), 2),
        ],
        "triglycerides_projected_band_mg_dl": [
            round(current_triglycerides * (1.0 - impulse * 0.25), 1),
            round(current_triglycerides * (1.0 - impulse * 0.11), 1),
        ],
    }
