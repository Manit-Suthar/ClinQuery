"""Local aggregate API. Start with uvicorn src.api:app."""
import json
import time
import asyncio
from collections import deque
import os
import secrets
import subprocess
import sys
from pathlib import Path
from decimal import Decimal
from typing import Literal

import duckdb
from fastapi import FastAPI, Header, HTTPException, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .metadata import CODE_PATTERNS, PUBLIC_UNITS
from .normalization import REGISTRY, VERSION
from .studio import hosted, active_pair, configured, router as studio_router
from .pipeline import COHORT, FIELDS, NORMALIZATIONS, REASONS

app = FastAPI()
app.include_router(studio_router)
origins = [s.strip() for s in os.getenv("CLINQUERY_ORIGINS", "").split(",") if s.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_origin_regex=None if hosted() else r"https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?",
                   allow_methods=["GET", "POST"], allow_headers=["Content-Type", "X-ClinQuery-Studio-Token", "X-ClinQuery-Run"], expose_headers=["X-ClinQuery-Run"])
if hosted():
    # Single-worker demo. Also cap traffic and request sizes at the reverse proxy.
    requests = deque()
    capacity = asyncio.Semaphore(4)

    @app.middleware("http")
    async def limit_demo(request, call_next):
        if request.url.path == "/health":
            return await call_next(request)
        now = time.monotonic()
        while requests and requests[0] < now - 60:
            requests.popleft()
        if len(requests) >= 120 or capacity.locked():
            return JSONResponse({"detail": "Service busy. Retry shortly."}, status_code=429)
        requests.append(now)
        if request.method == "POST":
            length = request.headers.get("content-length", "")
            if not length.isdecimal() or len(length) > 5 or int(length) > 8192:
                return JSONResponse({"detail": "Request too large."}, status_code=413)
        async with capacity:
            return await call_next(request)


MINIMUM = 10
SUPPRESSED = {"status": "suppressed", "patient_count": None,
              "reason": "Count is below the minimum cohort threshold (10) to protect patient privacy."}


@app.exception_handler(RequestValidationError)
async def invalid_request(request, exc):
    return JSONResponse({"detail": "Invalid query filters."}, status_code=422)


@app.exception_handler(duckdb.Error)
async def unavailable(request, exc):
    return JSONResponse({"detail": "Clean database unavailable."}, status_code=503)


def artifact_pair():
    return active_pair() or (
        Path(os.getenv("CLINQUERY_DB", "./outputs/clean.duckdb")),
        Path(os.getenv("CLINQUERY_REPORT", "./outputs/pipeline_report.json")),
    )


def connect(db_path=None):
    path, report = artifact_pair()
    db = duckdb.connect(str(db_path or path), read_only=True)
    if hosted():
        try:
            info = json.loads(report.read_text())
            expected = (info["run_id"], info["dates_shifted"])
            if db.execute("SELECT run_id, dates_shifted FROM build_metadata").fetchone() != expected:
                raise ValueError
        except (OSError, KeyError, ValueError, TypeError, duckdb.Error):
            db.close()
            raise HTTPException(503, "Matching dataset and report unavailable.") from None
    return db


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/studio-status")
def studio_status():
    return {"enabled": configured()}


@app.get("/stats")
def stats():
    try:
        db_path, report_path = artifact_pair()
        report = json.loads(report_path.read_text())
        with connect(db_path) as db:
            metadata = db.execute("SELECT run_id, dates_shifted FROM build_metadata").fetchone()
        if metadata != (report["run_id"], report["dates_shifted"]):
            raise ValueError
        tables = {t: {k: int(report["tables"][t][k]) for k in
                      ("input_rows", "accepted_rows", "rejected_rows")} for t in FIELDS}
        if tables["patients"]["accepted_rows"] < MINIMUM:
            return SUPPRESSED
        rejections = []
        for r in report["rejections"]:
            if r["source_file"] not in {t + ".csv" for t in FIELDS} or r["reason"] not in REASONS:
                raise ValueError
            rejections.append(dict(source_file=r["source_file"], reason=r["reason"],
                                   row_count=int(r["row_count"])))
        return dict(run_id=metadata[0], duration_seconds=report.get("duration_seconds"), tables=tables, rejections=rejections, dates_shifted=bool(report["dates_shifted"]),
                    normalization_stats={k: int(report["normalization_stats"][k]) for k in NORMALIZATIONS})
    except (OSError, ValueError, TypeError, KeyError, duckdb.Error):
        raise HTTPException(503, "Pipeline database and report must come from the same current run.") from None


@app.get("/research-question")
def research(response: Response):
    stages = ("diagnosed", "first_rx", "adults", "qualified")
    with connect() as db:
        response.headers["X-ClinQuery-Run"] = db.execute("SELECT run_id FROM build_metadata").fetchone()[0]
        counts = db.execute(COHORT + "SELECT " + ", ".join(
            f"(SELECT count(*) FROM {stage})" for stage in stages)).fetchone()
    if min(counts) < MINIMUM:
        return SUPPRESSED
    if any(0 < a - b < MINIMUM for a, b in zip(counts, counts[1:])):
        return {"patient_count": counts[-1], "reason": "Funnel withheld because a stage difference is below ten."}
    return {"patient_count": counts[-1], "funnel": dict(zip(stages, counts))}


class Filters(BaseModel):
    model_config = ConfigDict(extra="forbid")
    diagnosis_code: str | None = None
    diagnosis_codes: list[str] = Field(default_factory=list, max_length=20)
    diagnosis_mode: Literal["any", "all"] = "any"
    drug_name: str | None = None
    drug_code: str | None = None
    lab_unit: str | None = None
    lab_code: str | None = None
    lab_operator: Literal[">", ">=", "<", "<=", "="] | None = None
    lab_value: Decimal | None = Field(default=None, allow_inf_nan=False)
    min_age_at_drug: int | None = Field(None, ge=0)
    require_lab_after_drug: bool = False
    max_days_after_drug: int | None = Field(default=None, ge=1, le=36500)
    min_observations: int = Field(default=1, ge=1, le=1000)

    @model_validator(mode="after")
    def check_filters(self):
        if (self.lab_operator is None) != (self.lab_value is None):
            raise ValueError("Provide both comparison fields.")
        if self.drug_code is not None and self.drug_name is not None:
            raise ValueError("Choose one drug filter.")
        if self.diagnosis_code is not None and self.diagnosis_codes:
            raise ValueError("Choose a single diagnosis or a list.")
        if len(set(self.diagnosis_codes)) != len(self.diagnosis_codes):
            raise ValueError("Duplicate diagnosis codes.")
        if self.require_lab_after_drug and not (self.drug_code or self.drug_name):
            raise ValueError("Choose a medication to anchor later observations.")
        if self.max_days_after_drug is not None and not self.require_lab_after_drug:
            raise ValueError("A time window requires a later lab date.")
        if self.min_observations > 1 and self.lab_code is None:
            raise ValueError("Observation counts require a lab code.")
        return self


@app.post("/query")
def query(filters: Filters, response: Response):
    with connect() as db:
        run_id, = db.execute("SELECT run_id FROM build_metadata").fetchall()[0]
        result = count_cohort(db, filters)
    response.headers["X-ClinQuery-Run"] = run_id
    return result


def compare_measurement(raw, operator, threshold):
    from operator import eq, ge, gt, le, lt

    return {">": gt, ">=": ge, "<": lt, "<=": le, "=": eq}[operator](Decimal(raw), Decimal(threshold))


def count_cohort(db, filters):
    unit = filters.lab_unit
    if filters.lab_code is not None and unit is None:
        units = db.execute("SELECT DISTINCT coalesce(units, '') FROM observations WHERE code=? LIMIT 2",
                           [filters.lab_code]).fetchall()
        if len(units) > 1:
            raise HTTPException(400, "Multiple units available. Please specify lab_unit for this lab code.")
        if units:
            unit = units[0][0]
    if filters.lab_value is not None and filters.lab_code is None:
        raise HTTPException(400, "Specify lab_code for numeric comparisons.")
    params, predicates, drug, lab = [], [], [], []
    comparator = None
    join = ""
    if filters.drug_code is not None:
        drug.append("code = ?")
        params.append(filters.drug_code)
    if filters.drug_name is not None:
        drug.append("(lower(generic_name) = lower(?) OR list_contains(ingredients, lower(?)))")
        params.extend([filters.drug_name, filters.drug_name])
    if drug or filters.require_lab_after_drug or filters.min_age_at_drug is not None:
        where = " WHERE " + " AND ".join(drug) if drug else ""
        join = f"""JOIN (SELECT patient, min(start) first_day, min(age_at_start) first_age
                   FROM medications {where} GROUP BY patient) rx ON rx.patient=p.Id"""
    if filters.min_age_at_drug is not None:
        predicates.append("rx.first_age >= ?")
        params.append(filters.min_age_at_drug)
    if filters.diagnosis_code is not None:
        predicates.append("EXISTS (SELECT 1 FROM conditions WHERE patient=p.Id AND code=?)")
        params.append(filters.diagnosis_code)
    if filters.diagnosis_codes:
        predicates.append(
            "(SELECT count(DISTINCT code) FROM conditions WHERE patient=p.Id AND code IN (SELECT unnest(?))) >= ?"
        )
        params.extend([filters.diagnosis_codes,
                       len(filters.diagnosis_codes) if filters.diagnosis_mode == "all" else 1])
    if filters.lab_code is not None:
        lab.append("code=?")
        params.append(filters.lab_code)
    if unit is not None:
        lab.append("coalesce(units, '')=?")
        params.append(unit)
    if filters.lab_operator is not None:
        # Only the five validated SQL operator tokens can reach this expression.
        if (filters.lab_code == "4548-4" and unit == "%" and
                filters.lab_operator == ">" and filters.lab_value == Decimal("5.7")):
            lab.append("above_threshold")
        else:
            comparator = "compare_measurement_" + secrets.token_hex(8)
            db.create_function(comparator, compare_measurement,
                               ["VARCHAR", "VARCHAR", "VARCHAR"], "BOOLEAN")
            lab.append(f"{comparator}(value, ?, ?)")
            params.extend([filters.lab_operator, str(filters.lab_value)])
    if filters.require_lab_after_drug:
        lab.append("date > rx.first_day")
    if filters.max_days_after_drug is not None:
        lab.append("date_diff('day', rx.first_day, date) <= ?")
        params.append(filters.max_days_after_drug)
    if lab:
        predicates.append("(SELECT count(*) FROM observations WHERE patient=p.Id AND "
                          + " AND ".join(lab) + ") >= ?")
        params.append(filters.min_observations)
    where = " WHERE " + " AND ".join(predicates) if predicates else ""
    try:
        count = db.execute("SELECT count(DISTINCT p.Id) FROM patients p " + join + where, params).fetchall()[0][0]
    finally:
        if comparator:
            db.remove_function(comparator)
    if count < MINIMUM:
        return SUPPRESSED
    result = {"patient_count": count}
    if unit in PUBLIC_UNITS:
        result["lab_unit"] = unit
    return result


@app.get("/codes")
def codes():
    with connect() as db:
        return public_codes(db)


def public_codes(db):
    catalogs = {"diagnosis_codes": ("conditions", "code"), "drug_names": ("medications", "generic_name"),
                "drug_codes": ("medications", "code"), "lab_codes": ("observations", "code")}
    result = {}
    for key, (table, column) in catalogs.items():
        pattern = CODE_PATTERNS.get(table) if column == "code" else r"[A-Za-z0-9 .+()/-]{1,160}"
        if key == "lab_codes":
            rows = db.execute("""
                WITH ranked AS (
                    SELECT code, count(DISTINCT patient) AS n, count(DISTINCT coalesce(units, '')) > 1 AS mixed
                    FROM observations
                    WHERE regexp_full_match(code, ?) GROUP BY code
                    HAVING n >= ? ORDER BY n DESC, code LIMIT 100
                ), unit_counts AS (
                    SELECT code, coalesce(units, '') AS unit, count(DISTINCT patient) AS n
                    FROM observations JOIN ranked USING (code)
                    GROUP BY code, unit
                )
                SELECT ranked.code, ranked.n, ranked.mixed, unit_counts.unit
                FROM ranked LEFT JOIN unit_counts
                  ON ranked.code = unit_counts.code AND unit_counts.n >= ?
                ORDER BY ranked.n DESC, ranked.code, unit_counts.unit
            """, [pattern, MINIMUM, MINIMUM]).fetchall()
            labs = {}
            for code, count, mixed, unit in rows:
                entry = labs.setdefault(code, dict(code=code, patient_count=count, mixed_units=mixed, units=[]))
                if unit in PUBLIC_UNITS:
                    entry["units"].append(unit)
            result[key] = list(labs.values())
            continue
        rows = db.execute(f"""SELECT {column}, count(DISTINCT patient) AS n FROM {table}
                          WHERE regexp_full_match({column}, ?) GROUP BY 1 HAVING n >= ?
                          ORDER BY n DESC, 1 LIMIT 100""", [pattern, MINIMUM]).fetchall()
        result[key] = [{column: code, "patient_count": count} for code, count in rows]
    return result


@app.get("/demo/bad-inputs")
def bad_inputs():
    # Isolate the CLI's temporary environment overrides from concurrent API requests.
    script = Path(__file__).resolve().parents[1] / "scripts" / "demo_bad_inputs.py"
    env = {k: v for k, v in os.environ.items() if not k.startswith("CLINQUERY_")}
    try:
        result = subprocess.run([sys.executable, script, "--json"], env=env, timeout=30,
                                capture_output=True, check=True)
        return json.loads(result.stdout)
    except (OSError, subprocess.SubprocessError, ValueError):
        raise HTTPException(503, "Synthetic checks could not complete.") from None


@app.get("/demo/differencing-attack")
def differencing_attack():
    ages = [17, *range(21, 32)]
    total = len(ages)
    excluded = sum(age != 17 for age in ages)
    return {
        "fictional": True,
        "query_a": {"label": "All fictional diabetes patients", "count": total},
        "query_b": {"label": "Fictional diabetes patients excluding age 17", "count": excluded},
        "difference": total - excluded,
        "explanation": "Both counts pass the minimum of ten. Subtraction reveals one 17-year-old. "
                       "Fictional data lets us show this risk without exposing a real patient.",
        "defenses": [
            "Track overlapping queries and limit the query budget.",
            "Round counts or group them into ranges.",
            "Add calibrated noise with differential privacy.",
        ],
    }


@app.get("/catalog")
def catalog(search: str = ""):
    # Labels come from reviewed terminology rather than uploaded descriptions.
    labels = {"44054006": "Type 2 diabetes mellitus", "15777000": "Prediabetes",
              "4548-4": "Hemoglobin A1c", "10834-0": "Calculated globulin"}
    aliases = {"4548-4": ["HbA1c", "A1c", "glycated hemoglobin"]}
    published = codes()
    result = []
    for field, system in [("diagnosis_codes", "SNOMED CT"), ("drug_codes", "RxNorm"),
                          ("lab_codes", "LOINC / local")]:
        for entry in published[field]:
            code = entry["code"]
            record = REGISTRY["products"].get(code, {}) if field == "drug_codes" else {}
            label = record.get("product") or labels.get(code) or code
            synonyms = aliases.get(code, [])
            searchable = " ".join([code, label, *synonyms, *record.get("ingredients", [])])
            if search.casefold() in searchable.casefold():
                result.append({**entry, "system": system, "label": label,
                               "ingredients": record.get("ingredients", []), "aliases": synonyms,
                               "normalization": record.get("status", "validated code")})
    return {"concepts": result}


class InterpretationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(min_length=1, max_length=400)
    mode: Literal["offline", "ai"] = "offline"
    external_opt_in: bool = False


@app.get("/interpret/status")
def interpret_status():
    from .ai_interpret import ai_provider_status

    return {"configured": False} if hosted() else ai_provider_status()


@app.get("/recommendations")
def recommendations():
    from .ai_interpret import research_recommendations

    return {"recommendations": research_recommendations()}


def _run_ai_interpretation(question: str, external_opt_in: bool, provider=None):
    from .ai_interpret import (
        GeminiInterpretationProvider,
        screen_question,
        validate_ai_payload,
    )

    if not external_opt_in:
        raise HTTPException(
            400,
            "Explicit opt-in is required before sending a research question to an external AI provider.",
        )

    blocked_reason = screen_question(question)
    if blocked_reason is not None:
        return {
            "status": "blocked",
            "method": "ai",
            "provider_status": "blocked_locally",
            "requires_review": True,
            "auto_executed": False,
            "definition": None,
            "blocked_reason": blocked_reason,
            "message": (
                "Question was blocked locally before transmission because it may contain "
                "identifying information, individual-record requests, or unsafe instructions."
            ),
        }

    active_provider = provider or GeminiInterpretationProvider()
    if not active_provider.is_configured():
        return {
            "status": "unavailable",
            "method": "ai",
            "provider": active_provider.name,
            "provider_status": "credentials_missing",
            "requires_review": True,
            "auto_executed": False,
            "definition": None,
            "message": (
                "External AI credentials are not configured (set GEMINI_API_KEY or GOOGLE_API_KEY). "
                "No text was transmitted. Switch to offline interpretation to continue."
            ),
        }

    try:
        raw_payload = active_provider.interpret(question)
    except Exception:
        return {
            "status": "unavailable",
            "method": "ai",
            "provider": active_provider.name,
            "provider_status": "provider_error",
            "requires_review": True,
            "auto_executed": False,
            "definition": None,
            "message": (
                "The external AI provider could not complete interpretation. "
                "Switch to offline interpretation or try again."
            ),
        }

    definition, note = validate_ai_payload(raw_payload)
    if definition is None:
        return {
            "status": "clarify",
            "method": "ai",
            "provider": active_provider.name,
            "provider_status": "ok",
            "requires_review": True,
            "auto_executed": False,
            "definition": None,
            "message": note,
        }

    try:
        validated = Filters.model_validate(definition).model_dump(mode="json", exclude_defaults=True)
    except ValueError:
        return {
            "status": "clarify",
            "method": "ai",
            "provider": active_provider.name,
            "provider_status": "ok",
            "requires_review": True,
            "auto_executed": False,
            "definition": None,
            "message": "The AI-proposed filters were contradictory or invalid. Please clarify the question.",
        }

    return {
        "status": "review",
        "method": "ai",
        "provider": active_provider.name,
        "provider_status": "ok",
        "requires_review": True,
        "auto_executed": False,
        "definition": validated,
        "message": note,
    }


@app.post("/interpret")
def interpret_question(body: InterpretationRequest):
    if body.mode == "ai" and hosted():
        raise HTTPException(403, "External AI is disabled on this host.")
    if body.mode == "ai":
        return _run_ai_interpretation(body.question, body.external_opt_in)

    from .interpret import interpret

    parameters = interpret(body.question)
    if parameters is not None:
        try:
            validated = Filters.model_validate(parameters).model_dump(mode="json", exclude_defaults=True)
        except ValueError:
            parameters = None
        else:
            return {"status": "review", "method": "offline", "definition": validated,
                    "requires_review": True, "auto_executed": False,
                    "message": "Review the structured filters before running the query."}
    return {"status": "clarify", "method": "offline", "definition": None,
            "requires_review": True, "auto_executed": False,
            "message": "Use an explicit diagnosis such as type 2 diabetes or prediabetes, metformin, and a numeric HbA1c percent threshold. Unsupported text was discarded."}


def _active_run_id() -> str:
    with connect() as db:
        return db.execute("SELECT run_id FROM build_metadata").fetchone()[0]


@app.get("/intelligence/summary")
def intelligence_summary():
    from .intelligence import CONFIG_VERSION, get_cached_analysis, store_cached_analysis

    run_id = _active_run_id()
    cached = get_cached_analysis(run_id)
    if cached is not None:
        return {"status": "ready", **cached}

    # Check if a matching local report file exists for the default artifact path.
    db_path, report_path = artifact_pair()
    candidate = report_path.parent / "intelligence_report.json"
    if active_pair() is None and candidate.is_file():
        try:
            disk_report = json.loads(candidate.read_text(encoding="utf-8"))
            if (
                disk_report.get("dataset_run_id") == run_id
                and disk_report.get("config_version") == CONFIG_VERSION
            ):
                store_cached_analysis(disk_report)
                return {"status": "ready", **disk_report}
        except (OSError, ValueError, TypeError):
            pass

    return {
        "status": "not_run",
        "can_analyze": not hosted(),
        "dataset_run_id": run_id,
        "config_version": CONFIG_VERSION,
        "message": "No anomaly analysis cached for the active dataset run. Run analysis to inspect aggregate findings.",
    }


@app.post("/intelligence/analyze")
def intelligence_analyze():
    if hosted():
        raise HTTPException(403, "Analysis must be prepared by the host.")
    from .intelligence import analyze_database, get_cached_analysis, store_cached_analysis

    with connect() as db:
        run_id = db.execute("SELECT run_id FROM build_metadata").fetchone()[0]
        cached = get_cached_analysis(run_id)
        if cached is not None:
            return {"status": "ready", **cached}
        report = analyze_database(db)
    store_cached_analysis(report)
    return {"status": "ready", **report}


@app.post("/research/receipt")
def receipt(filters: Filters, x_clinquery_run: str | None = Header(default=None)):
    db_path, report_path = artifact_pair()
    with connect(db_path) as db:
        run_id, shifted = db.execute("SELECT run_id, dates_shifted FROM build_metadata").fetchone()
        if x_clinquery_run is not None and run_id != x_clinquery_run:
            raise HTTPException(409, "The active dataset changed. Run the study again before exporting.")
        try:
            report = json.loads(report_path.read_text())
            if (report["run_id"], report["dates_shifted"]) != (run_id, shifted):
                raise ValueError
        except (OSError, KeyError, ValueError, TypeError):
            raise HTTPException(503, "Pipeline database and report must come from the same current run.") from None
        listing = public_codes(db)
        diagnoses = {row["code"] for row in listing["diagnosis_codes"]}
        drugs = {row["code"] for row in listing["drug_codes"]}
        labs = {row["code"]: row["units"] for row in listing["lab_codes"]}
        names = {row["generic_name"] for row in listing["drug_names"]}
        names.update(ingredient for code in drugs
                     for ingredient in REGISTRY["products"].get(code, {}).get("ingredients", []))
        selected_diagnoses = filters.diagnosis_codes or ([filters.diagnosis_code] if filters.diagnosis_code else [])
        if (not set(selected_diagnoses) <= diagnoses or
                (filters.drug_code is not None and filters.drug_code not in drugs) or
                (filters.drug_name is not None and filters.drug_name.lower() not in names) or
                (filters.lab_code is not None and filters.lab_code not in labs) or
                (filters.lab_unit is not None and filters.lab_unit not in labs.get(filters.lab_code, []))):
            raise HTTPException(400, "Receipt export supports publication-approved clinical concepts only.")
        result = count_cohort(db, filters)
    definition = filters.model_dump(mode="json", exclude_defaults=True)
    question = ["How many distinct patients match"]
    if selected_diagnoses:
        question.append(f"{filters.diagnosis_mode.upper()} of diagnoses {', '.join(selected_diagnoses)}")
    if filters.drug_name or filters.drug_code:
        question.append(f"medication {filters.drug_name or filters.drug_code}")
    if filters.min_age_at_drug is not None:
        question.append(f"age {filters.min_age_at_drug} or older at the earliest eligible prescription")
    if filters.lab_code or filters.require_lab_after_drug:
        lab = f"{filters.min_observations} or more matching observations"
        if filters.lab_code:
            lab += f" for lab {filters.lab_code}"
        if filters.lab_operator:
            lab += f" {filters.lab_operator} {filters.lab_value} {result.get('lab_unit', filters.lab_unit or '')}"
        if filters.require_lab_after_drug:
            lab += " on a later calendar day"
        if filters.max_days_after_drug is not None:
            lab += f" within {filters.max_days_after_drug} days"
        question.append(lab)
    if len(question) == 1:
        question = ["How many distinct patients are in the dataset"]
    return {
        "query_schema_version": "2", "pipeline_version": "evolution-1",
        "normalization_version": report.get("normalization_version", VERSION),
        "dataset_run_id": run_id, "dates_shifted": shifted,
        "definition": definition, "question": ", ".join(question).replace("match,", "match") + "?",
        "result": result, "privacy": {"minimum_patients": MINIMUM},
        "limitations": ["A receipt recomputes the query on the selected run.",
                        "Threshold suppression alone permits cross-query differencing.",
                        "Arbitrary queries have no independent verification claim."],
    }


@app.post("/research/progression")
def progression(filters: Filters):
    stages = [
        ("Diagnosis", ("diagnosis_code", "diagnosis_codes", "diagnosis_mode")),
        ("Medication and age", ("drug_code", "drug_name", "min_age_at_drug")),
        ("Measurements and timing", ("lab_code", "lab_unit", "lab_operator", "lab_value",
                                     "require_lab_after_drug", "max_days_after_drug", "min_observations")),
    ]
    definition = filters.model_dump(exclude_defaults=True)
    selected = {}
    with connect() as db:
        final = count_cohort(db, filters)
        if final["patient_count"] is None:
            return SUPPRESSED
        candidates = []
        for label, keys in stages:
            additions = {key: definition[key] for key in keys if key in definition}
            if not additions:
                continue
            selected.update(additions)
            count = count_cohort(db, Filters.model_validate(selected))["patient_count"]
            candidates.append((label, count))
    released = [final["patient_count"]]
    result = []
    for label, count in candidates:
        if count is None or any(0 < abs(count - other) < MINIMUM for other in released):
            result.append({"stage": label, "status": "withheld", "patient_count": None})
        else:
            result.append({"stage": label, "status": "released", "patient_count": count})
            released.append(count)
    return {"stages": result, "patient_count": final["patient_count"]}
