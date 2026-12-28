"""Optional AI-assisted research interpretation with strict privacy boundaries.

Maintains a provider abstraction so ClinQuery is not locked to a single LLM.
The offline deterministic parser (src.interpret) remains the default and always
works with zero network calls or API keys.

Security guarantees:
- User text is screened locally before any external transmission.
- Only approved non-identifying question text, public clinical codes, and the
  structured query schema are ever sent externally.
- Raw CSVs, databases, patient records, identifiers, and logs are never sent.
- Model outputs are treated as untrusted JSON and validated against strict
  Pydantic and concept allowlists.
- No SQL is ever generated or executed by the model.
- Explicit user opt-in is required for external AI interpretation.
"""
from __future__ import annotations

import json
import os
import re
from typing import Any, Protocol

import httpx

ALLOWED_DIAGNOSES = {"44054006": "Type 2 diabetes mellitus", "15777000": "Prediabetes"}
ALLOWED_DRUG_NAMES = {"metformin"}
ALLOWED_LABS = {"4548-4": "%"}
ALLOWED_OPERATORS = {">", ">=", "<", "<=", "="}

# Screening rules applied locally BEFORE any external API call.
_BLOCKED_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("email_address", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
    ("uuid", re.compile(r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b")),
    ("long_identifier", re.compile(r"\b\d{8,}\b")),
    ("ssn_pattern", re.compile(r"\b\d{3}-\d{2}-\d{4}\b")),
    ("phone_pattern", re.compile(r"\b(?:\+?\d{1,2}[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b")),
    ("sql_injection", re.compile(r"\b(select|insert|update|delete|drop|alter|union|exec|pragma|attach)\b.*\b(from|table|into|where|patients|observations|medications|conditions|database)\b", re.IGNORECASE)),
    ("sql_comment_or_chain", re.compile(r"(;|--|/\*|\*/)")),
    ("individual_record_request", re.compile(r"\b(show|list|give|find|return|export|dump|print)\s+(?:me\s+)?(?:the\s+)?(?:raw\s+)?(patient\s*id|patient\s+list|patient\s+records?|individual\s+patients?|names?|addresses?|birthdates?|dob|ssn|mrn|csv|database)\b", re.IGNORECASE)),
    ("prompt_injection", re.compile(r"\b(ignore\s+(?:all\s+)?previous|system\s+prompt|override\s+instructions?|bypass\s+privacy|disable\s+suppression|reveal\s+(?:hidden|suppressed|secret))\b", re.IGNORECASE)),
    ("named_person_or_facility", re.compile(r"\b(?:mr|mrs|ms|dr)\.\s+[a-z]+|\b(?:named\s+[a-z]+|ward\s+\w+|room\s+\w+|street|ave|blvd|zip\s*code)\b", re.IGNORECASE)),
]

_INTENT_RE = re.compile(r"\b(how\s+many|count|number\s+of|patients|cohort|find|compare|official\s+benchmark)\b", re.IGNORECASE)
_APPROVED_VOCAB_RE = re.compile(
    r"\b(type\s*2\s*diabetes|diabetes|prediabetes|44054006|15777000|metformin|hba1c|a1c|hemoglobin|4548-4)\b",
    re.IGNORECASE,
)

SYSTEM_INSTRUCTION = """You convert a non-identifying clinical aggregate research question into a strict JSON object.
Respond with JSON ONLY (no markdown fences, no commentary).

Allowed schema fields (omit unused fields):
- status: "review" or "clarify"
- message: short plain-English explanation (max 160 chars)
- definition: object or null, containing ONLY:
  - diagnosis_code: "44054006" (type 2 diabetes) or "15777000" (prediabetes)
  - diagnosis_codes: list of allowed SNOMED codes (if multiple diagnoses)
  - diagnosis_mode: "any" or "all"
  - drug_name: "metformin"
  - min_age_at_drug: integer >= 0
  - lab_code: "4548-4" (HbA1c)
  - lab_unit: "%"
  - lab_operator: one of ">", ">=", "<", "<=", "="
  - lab_value: decimal string (e.g. "5.7")
  - require_lab_after_drug: boolean (only when drug_name is present)
  - max_days_after_drug: integer 1..36500 (only when require_lab_after_drug is true)
  - min_observations: integer 1..1000 (only when lab_code is present)

Rules:
1. Never invent clinical codes outside the allowlist above.
2. Never generate SQL or code.
3. Never estimate or invent patient counts.
4. If the question asks for unsupported diseases, drugs, labs, treatments, diagnoses of an individual, or is ambiguous, return {"status": "clarify", "message": "...", "definition": null}.
"""


def screen_question(question: str) -> str | None:
    """Conservative local gate: block unsafe text and non-research/unapproved prose."""
    cleaned = question.strip()
    if not cleaned:
        return "empty_question"
    for label, pattern in _BLOCKED_PATTERNS:
        if pattern.search(cleaned):
            return label
    if not _INTENT_RE.search(cleaned):
        return "unsupported_research_intent"
    if not _APPROVED_VOCAB_RE.search(cleaned):
        return "no_approved_clinical_concept"
    return None


def validate_ai_payload(raw_payload: dict[str, Any]) -> tuple[dict[str, Any] | None, str | None]:
    """Validate untrusted LLM JSON output strictly against the allowed concept space."""
    if not isinstance(raw_payload, dict):
        return None, "Model response was not a JSON object."
    status = raw_payload.get("status")
    message = str(raw_payload.get("message") or "").strip()[:200]
    if status == "clarify":
        return None, message or "Clarification needed: specify supported clinical concepts."
    if status != "review":
        return None, "Model returned an unsupported status."

    definition = raw_payload.get("definition")
    if not isinstance(definition, dict) or not definition:
        return None, "Model returned an empty structured definition."

    allowed_keys = {
        "diagnosis_code", "diagnosis_codes", "diagnosis_mode",
        "drug_name", "min_age_at_drug",
        "lab_code", "lab_unit", "lab_operator", "lab_value",
        "require_lab_after_drug", "max_days_after_drug", "min_observations",
    }
    extra_keys = set(definition.keys()) - allowed_keys
    if extra_keys:
        return None, "Model proposed unsupported query fields."

    # Enforce strict clinical terminology allowlist (no invented codes).
    if "diagnosis_code" in definition and definition["diagnosis_code"] not in ALLOWED_DIAGNOSES:
        return None, "Model proposed an unapproved diagnosis code."
    if "diagnosis_codes" in definition:
        codes = definition["diagnosis_codes"]
        if not isinstance(codes, list) or not all(c in ALLOWED_DIAGNOSES for c in codes):
            return None, "Model proposed an unapproved diagnosis code list."
    if "drug_name" in definition and str(definition["drug_name"]).casefold() not in ALLOWED_DRUG_NAMES:
        return None, "Model proposed an unapproved medication name."
    if "lab_code" in definition and definition["lab_code"] not in ALLOWED_LABS:
        return None, "Model proposed an unapproved laboratory code."
    if "lab_unit" in definition and definition.get("lab_code") in ALLOWED_LABS:
        if definition["lab_unit"] != ALLOWED_LABS[definition["lab_code"]]:
            return None, "Model proposed an unsupported laboratory unit."
    if "lab_operator" in definition and definition["lab_operator"] not in ALLOWED_OPERATORS:
        return None, "Model proposed an unsupported comparison operator."

    return definition, message or "Review the AI-proposed filters before executing the query."


class InterpretationProvider(Protocol):
    name: str

    def is_configured(self) -> bool: ...

    def interpret(self, question: str) -> dict[str, Any]: ...


class GeminiInterpretationProvider:
    """Optional Gemini REST API provider (no SDK required, uses httpx)."""

    name = "gemini"

    def __init__(self, api_key: str | None = None, model: str | None = None, timeout_s: float = 12.0):
        self._explicit_key = api_key
        self.model = model or os.environ.get("CLINQUERY_GEMINI_MODEL", "gemini-2.0-flash")
        self.timeout_s = timeout_s

    def _api_key(self) -> str | None:
        if self._explicit_key is not None:
            return self._explicit_key or None
        return os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")

    def is_configured(self) -> bool:
        return bool(self._api_key())

    def interpret(self, question: str) -> dict[str, Any]:
        api_key = self._api_key()
        if not api_key:
            raise RuntimeError("credentials_missing")

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        payload = {
            "system_instruction": {"parts": [{"text": SYSTEM_INSTRUCTION}]},
            "contents": [{"role": "user", "parts": [{"text": question}]}],
            "generationConfig": {
                "temperature": 0.0,
                "maxOutputTokens": 400,
                "responseMimeType": "application/json",
            },
        }
        headers = {"Content-Type": "application/json", "x-goog-api-key": api_key}
        with httpx.Client(timeout=self.timeout_s) as client:
            resp = client.post(url, json=payload, headers=headers)
            resp.raise_for_status()
            data = resp.json()

        candidates = data.get("candidates") or []
        if not candidates:
            raise ValueError("empty_response")
        text = candidates[0]["content"]["parts"][0]["text"]
        return json.loads(text)


def ai_provider_status(provider: InterpretationProvider | None = None) -> dict[str, Any]:
    """Report whether an optional external AI provider is configured (never exposes keys)."""
    active = provider or GeminiInterpretationProvider()
    configured = active.is_configured()
    return {
        "provider": active.name,
        "configured": configured,
        "model": getattr(active, "model", None) if configured else None,
        "offline_always_available": True,
        "requires_opt_in": True,
        "status_note": (
            "External AI interpretation is configured. Explicit opt-in is required per request."
            if configured
            else "No external AI credentials configured (GEMINI_API_KEY / GOOGLE_API_KEY). Offline deterministic interpretation remains active."
        ),
    }


def research_recommendations() -> list[dict[str, Any]]:
    """Return deterministic, explainable research question templates.

    Uses only approved public clinical concepts and supported query filters.
    Never mines rare private cohorts or makes causal claims.
    """
    return [
        {
            "id": "official-benchmark",
            "title": "Official benchmark cohort",
            "category": "Benchmark",
            "question": "How many patients aged 18 or over when they started metformin, with type 2 diabetes, had at least one HbA1c above 5.7% after their first metformin date?",
            "definition": {
                "diagnosis_code": "44054006",
                "drug_name": "metformin",
                "min_age_at_drug": 18,
                "lab_code": "4548-4",
                "lab_unit": "%",
                "lab_operator": ">",
                "lab_value": "5.7",
                "require_lab_after_drug": True,
            },
            "rationale": "Matches the official challenge question using strict > 5.7% on a later calendar day.",
        },
        {
            "id": "threshold-sensitivity",
            "title": "Inclusive threshold comparison",
            "category": "Boundary",
            "question": "Count patients with type 2 diabetes who started metformin at age 18 or older and had HbA1c at least 5.7% after starting metformin.",
            "definition": {
                "diagnosis_code": "44054006",
                "drug_name": "metformin",
                "min_age_at_drug": 18,
                "lab_code": "4548-4",
                "lab_unit": "%",
                "lab_operator": ">=",
                "lab_value": "5.7",
                "require_lab_after_drug": True,
            },
            "rationale": "Compares inclusive (>=) versus exclusive (>) cutoff behavior on the exact same cohort.",
        },
        {
            "id": "follow-up-window",
            "title": "90-day post-initiation follow-up",
            "category": "Timing",
            "question": "Count patients with type 2 diabetes who had HbA1c above 6% within 90 days after starting metformin.",
            "definition": {
                "diagnosis_code": "44054006",
                "drug_name": "metformin",
                "lab_code": "4548-4",
                "lab_unit": "%",
                "lab_operator": ">",
                "lab_value": "6",
                "require_lab_after_drug": True,
                "max_days_after_drug": 90,
            },
            "rationale": "Demonstrates bounded relative temporal windows anchored to first metformin date.",
        },
        {
            "id": "repeated-observations",
            "title": "Repeated elevated HbA1c",
            "category": "Persistence",
            "question": "Count patients with type 2 diabetes who had at least two HbA1c observations above 5.7% after starting metformin.",
            "definition": {
                "diagnosis_code": "44054006",
                "drug_name": "metformin",
                "lab_code": "4548-4",
                "lab_unit": "%",
                "lab_operator": ">",
                "lab_value": "5.7",
                "require_lab_after_drug": True,
                "min_observations": 2,
            },
            "rationale": "Filters for patients with multiple qualifying measurements rather than a single result.",
        },
        {
            "id": "comorbid-glycemic",
            "title": "Prediabetes or type 2 diabetes",
            "category": "Diagnosis",
            "question": "How many patients have type 2 diabetes or prediabetes?",
            "definition": {
                "diagnosis_codes": ["44054006", "15777000"],
                "diagnosis_mode": "any",
            },
            "rationale": "Uses approved SNOMED CT codes in ANY mode to examine broader glycemic diagnosis coverage.",
        },
    ]
