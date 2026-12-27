"""Local aggregate API. Start with uvicorn src.api:app."""
import json
import os
from pathlib import Path
from typing import Literal

import duckdb
from fastapi import FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, model_validator

from .pipeline import COHORT, FIELDS, NORMALIZATIONS, REASONS

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origin_regex=r"https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?",
                   allow_methods=["GET", "POST"], allow_headers=["Content-Type"])
MINIMUM = 10
SUPPRESSED = {"status": "suppressed", "patient_count": None,
              "reason": "Count is below the minimum cohort threshold (10) to protect patient privacy."}


@app.exception_handler(RequestValidationError)
async def invalid_request(request, exc):
    return JSONResponse({"detail": "Invalid query filters."}, status_code=422)


@app.exception_handler(duckdb.Error)
async def unavailable(request, exc):
    return JSONResponse({"detail": "Clean database unavailable."}, status_code=503)


def connect():
    return duckdb.connect(os.getenv("CLINQUERY_DB", "./outputs/clean.duckdb"), read_only=True)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/stats")
def stats():
    try:
        report = json.loads(Path(os.getenv("CLINQUERY_REPORT", "./outputs/pipeline_report.json")).read_text())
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
        return dict(tables=tables, rejections=rejections, dates_shifted=bool(report["dates_shifted"]),
                    normalization_stats={k: int(report["normalization_stats"][k]) for k in NORMALIZATIONS})
    except (OSError, ValueError, TypeError, KeyError):
        raise HTTPException(503, "Pipeline report unavailable.") from None


@app.get("/research-question")
def research():
    stages = ("diagnosed", "first_rx", "adults", "qualified")
    with connect() as db:
        counts = db.execute(COHORT + "SELECT " + ", ".join(
            f"(SELECT count(*) FROM {stage})" for stage in stages)).fetchone()
    if min(counts) < MINIMUM:
        return SUPPRESSED
    return {"patient_count": counts[-1], "funnel": dict(zip(stages, counts))}


class Filters(BaseModel):
    model_config = ConfigDict(extra="forbid")
    diagnosis_code: str | None = None
    drug_name: str | None = None
    drug_code: str | None = None
    lab_code: str | None = None
    lab_operator: Literal[">", ">=", "<", "<=", "="] | None = None
    lab_value: FiniteFloat | None = None
    min_age_at_drug: int | None = Field(None, ge=0)
    require_lab_after_drug: bool = False

    @model_validator(mode="after")
    def check_filters(self):
        if (self.lab_operator is None) != (self.lab_value is None):
            raise ValueError("Provide both comparison fields.")
        if self.drug_code is not None and self.drug_name is not None:
            raise ValueError("Choose one drug filter.")
        return self


@app.post("/query")
def query(filters: Filters):
    params, predicates, drug, lab = [], [], [], []
    join = ""
    if filters.drug_code is not None:
        drug.append("code = ?")
        params.append(filters.drug_code)
    if filters.drug_name is not None:
        drug.append("lower(generic_name) = lower(?)")
        params.append(filters.drug_name)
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
    if filters.lab_code is not None:
        lab.append("code=?")
        params.append(filters.lab_code)
    if filters.lab_operator is not None:
        # Only the five validated SQL operator tokens can reach this expression.
        lab.append(f"try_cast(value AS DOUBLE) {filters.lab_operator} ?")
        params.append(filters.lab_value)
    if filters.require_lab_after_drug:
        lab.append("date > rx.first_day")
    if lab:
        predicates.append("EXISTS (SELECT 1 FROM observations WHERE patient=p.Id AND "
                          + " AND ".join(lab) + ")")
    where = " WHERE " + " AND ".join(predicates) if predicates else ""
    with connect() as db:
        count = db.execute("SELECT count(DISTINCT p.Id) FROM patients p " + join + where, params).fetchone()[0]
    return SUPPRESSED if count < MINIMUM else {"patient_count": count}


@app.get("/codes")
def codes():
    catalogs = {"diagnosis_codes": ("conditions", "code"), "drug_names": ("medications", "generic_name"),
                "drug_codes": ("medications", "code"), "lab_codes": ("observations", "code")}
    result = {}
    with connect() as db:
        for key, (table, column) in catalogs.items():
            rows = db.execute(f"""SELECT {column}, count(DISTINCT patient) AS n FROM {table}
                              WHERE {column} <> '' GROUP BY 1 HAVING n >= ?
                              ORDER BY n DESC, 1 LIMIT 100""", [MINIMUM]).fetchall()
            result[key] = [{column: code, "patient_count": count} for code, count in rows]
    return result
