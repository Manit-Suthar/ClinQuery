"""Build a pseudonymized clinical DuckDB from four source CSVs."""
import argparse
import calendar
import csv
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import tempfile
import time
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path

import duckdb

if __package__:
    from .metadata import CODE_PATTERNS, PUBLIC_UNITS
    from .normalization import VERSION, canonical_measurement, ingredients
else:
    from metadata import CODE_PATTERNS, PUBLIC_UNITS
    from normalization import VERSION, canonical_measurement, ingredients


# Allowlist output columns. Free-text descriptions and encounter IDs stay private.
FIELDS = {
    "patients": ("Id", "BIRTHDATE", "DEATHDATE", "adult_date"),
    "conditions": ("PATIENT", "START", "STOP", "CODE"),
    "medications": ("PATIENT", "START", "STOP", "CODE", "generic_name", "age_at_start", "ingredients"),
    "observations": ("PATIENT", "DATE", "CODE", "VALUE", "UNITS", "above_threshold"),
}
DATES = {"BIRTHDATE", "DEATHDATE", "START", "STOP", "DATE", "adult_date"}
NORMALIZATIONS = ("timestamp_rows", "metformin_rows", "blank_optional_date_rows",
                  "hba1c_unit_pass_rows", "free_text_values_removed", "medication_mapped_rows",
                  "medication_combination_rows", "medication_unmapped_rows", "lab_converted_rows")
REASONS = {"missing_patient", "unknown_patient", "conflicting_patient_record", "invalid_date",
           "wrong_hba1c_unit", "non_numeric_hba1c", "incorrect_field_count", "exact_duplicate", "invalid_code", "unsafe_unit"}
COHORT = """
WITH diagnosed AS (
    SELECT Id FROM patients p WHERE EXISTS (
        SELECT 1 FROM conditions c WHERE c.patient=p.Id AND c.code='44054006')
), first_rx AS (
    SELECT patient, min(start) AS first_day FROM medications JOIN diagnosed ON patient=Id
    WHERE list_contains(ingredients, 'metformin') GROUP BY patient
), adults AS (
    SELECT patient, first_day FROM first_rx JOIN patients ON patient=Id
    WHERE adult_date <= first_day
), qualified AS (
    SELECT patient FROM adults a WHERE EXISTS (
        SELECT 1 FROM observations o WHERE o.patient=a.patient AND o.code='4548-4'
        AND o.units='%' AND o.above_threshold AND o.date > a.first_day)
)
"""
RESEARCH = COHORT + "SELECT count(*) FROM qualified"


def anniversary(birth, year):
    day = min(birth.day, calendar.monthrange(year, birth.month)[1])
    return date(year, birth.month, day)



def calendar_day(value):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:[T ].+)?", value):
        raise ValueError
    return datetime.fromisoformat(value.replace("Z", "+00:00")).date()


def generic_name(code, description):
    if code == "860975" or re.search(r"\bmetformin\b", description, re.I):
        return "metformin"
    return None


class Rejected(Exception):
    """Contains only a fixed reason label."""


def clean(table, row, identities, key, shift_key, norms):
    id_col = FIELDS[table][0]
    raw = row[id_col]
    if not raw.strip():
        raise Rejected("missing_patient")
    if table != "patients" and raw not in identities:
        raise Rejected("unknown_patient")
    if table == "patients":
        if raw in identities:
            raise Rejected("conflicting_patient_record")
        token = hmac.digest(key, raw.encode(), "sha256").hex()
        offset = 0
        if shift_key is not None:
            offset = int.from_bytes(hmac.digest(shift_key, raw.encode(), "sha256")[:4], "big") % 731 - 365
    else:
        token, offset, birth = identities[raw]
        if row["CODE"] in identities or not re.fullmatch(CODE_PATTERNS[table], row["CODE"]):
            raise Rejected("invalid_code")

    touched = []
    timestamp = False
    try:
        for col in FIELDS[table]:
            if col in DATES and col != "adult_date":
                if not row[col] and col in ("STOP", "DEATHDATE"):
                    row[col] = None
                    touched.append("blank_optional_date_rows")
                else:
                    timestamp |= len(row[col]) > 10
                    row[col] = calendar_day(row[col])
        if table == "patients":
            birth = row["BIRTHDATE"]
            row["adult_date"] = anniversary(birth, birth.year + 18)
        if table == "medications":
            start = row["START"]
            row["age_at_start"] = start.year - birth.year - (start < anniversary(birth, start.year))
        for col in DATES.intersection(row):
            if row[col] is not None:
                row[col] += timedelta(days=offset)
    except (ValueError, OverflowError):
        raise Rejected("invalid_date") from None

    if table == "medications":
        mapped = ingredients(row["CODE"])
        metformin = generic_name(row["CODE"], row["DESCRIPTION"])
        if metformin and "metformin" not in mapped:
            mapped = sorted([*mapped, "metformin"])
        row["ingredients"] = mapped
        row["generic_name"] = " + ".join(mapped) or None
        if mapped:
            touched.append("medication_mapped_rows")
        else:
            touched.append("medication_unmapped_rows")
        if len(mapped) > 1:
            touched.append("medication_combination_rows")
        if "metformin" in mapped:
            touched.append("metformin_rows")
    if table == "observations":
        row["above_threshold"] = None
        hba = row["CODE"] == "4548-4"
        if hba and row["UNITS"].strip() != "%":
            raise Rejected("wrong_hba1c_unit")
        unit = row["UNITS"].strip()
        if unit in identities or unit not in PUBLIC_UNITS:
            raise Rejected("unsafe_unit")
        row["UNITS"] = unit
        try:
            value = Decimal(row["VALUE"])
            if not value.is_finite():
                raise InvalidOperation
        except InvalidOperation:
            if hba:
                raise Rejected("non_numeric_hba1c") from None
            if row["VALUE"]:
                touched.append("free_text_values_removed")
            row["VALUE"] = None
        else:
            normalized_unit, normalized_value = canonical_measurement(row["CODE"], unit, value)
            if normalized_unit != unit:
                touched.append("lab_converted_rows")
                row["UNITS"] = normalized_unit
                row["VALUE"] = str(normalized_value)
            if hba:
                touched.append("hba1c_unit_pass_rows")
                row["above_threshold"] = value > Decimal("5.7")
                row["UNITS"] = "%"
    if table == "patients":
        identities[raw] = token, offset, birth
    if timestamp:
        touched.append("timestamp_rows")
    for rule in touched:
        norms[rule] += 1
    row[id_col] = token
    return tuple(row[c] for c in FIELDS[table])


def flush(db, table, batch):
    if batch:
        selects = ", ".join("unnest(?)" for _ in batch[0])
        db.execute(f"INSERT INTO {table} SELECT {selects}", list(zip(*batch)))
        batch.clear()


def required_columns(table):
    required = set(FIELDS[table]) - {"adult_date", "above_threshold", "generic_name", "age_at_start", "ingredients"}
    if table == "medications":
        required.add("DESCRIPTION")
    return required


def validate_header(table, header):
    if not required_columns(table).issubset(header) or len(set(header)) != len(header):
        raise ValueError("invalid_header")


def ingest(db, folder, table, identities, key, shift_key, norms, progress):
    fields = FIELDS[table]
    types = ["DATE" if c in DATES else "BOOLEAN" if c == "above_threshold"
             else "INTEGER" if c == "age_at_start" else "VARCHAR[]" if c == "ingredients" else "VARCHAR" for c in fields]
    columns = ", ".join(f'"{c}" {t}' for c, t in zip(fields, types))
    db.execute(f"CREATE TABLE {table} ({columns})")
    filename = table + ".csv"
    batch, rejected = [], []
    stats = dict(input_rows=0, accepted_rows=0, rejected_rows=0)
    if progress:
        progress(table, 0)
    with (folder / filename).open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream, strict=True)
        header = next(reader, [])
        validate_header(table, header)
        # Exact source-field equality, independent of discarded private columns.
        seen = sqlite3.connect(":memory:")
        try:
            seen.execute("CREATE TABLE seen (record TEXT PRIMARY KEY) WITHOUT ROWID")
            for number, values in enumerate(reader, 2):
                stats["input_rows"] += 1
                try:
                    if len(values) != len(header):
                        raise Rejected("incorrect_field_count")
                    record = json.dumps(values, ensure_ascii=False)
                    if not seen.execute("INSERT OR IGNORE INTO seen VALUES (?)", (record,)).rowcount:
                        raise Rejected("exact_duplicate")
                    batch.append(clean(table, dict(zip(header, values)), identities, key, shift_key, norms))
                    stats["accepted_rows"] += 1
                except Rejected as exc:
                    rejected.append((filename, number, str(exc)))
                    stats["rejected_rows"] += 1
                if progress and stats["input_rows"] % 8192 == 0:
                    progress(table, stats["input_rows"])
                if len(batch) >= 8192:
                    flush(db, table, batch)
                if len(rejected) >= 8192:
                    flush(db, "rejection_rows", rejected)
        finally:
            seen.close()
    flush(db, table, batch)
    flush(db, "rejection_rows", rejected)
    if progress:
        progress(table, stats["input_rows"])
    return stats


def run(folder, output, report, shift=False, *, progress=None):
    started = time.monotonic()
    targets = [output.resolve(), report.resolve()]
    inputs = {(folder / (t + ".csv")).resolve() for t in FIELDS}
    if targets[0] == targets[1] or inputs.intersection(targets):
        raise ValueError("overlapping_paths")
    for path in targets:
        path.parent.mkdir(parents=True, exist_ok=True)
    secret = os.environ.get("CLINQUERY_HMAC_KEY")
    key = secret.encode() if secret else secrets.token_bytes(32)
    shift_key = hmac.digest(key, b"ClinQuery date offset key", "sha256") if shift else None
    run_id = secrets.token_hex(16)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        path = Path(tmp) / "clean.duckdb"
        with duckdb.connect(str(path)) as db:
            db.execute("CREATE TABLE build_metadata AS SELECT ? AS run_id, ? AS dates_shifted", [run_id, shift])
            db.execute("CREATE TABLE rejection_rows(source_file VARCHAR,row_number BIGINT,reason VARCHAR)")
            ids = {}
            norms = dict.fromkeys(NORMALIZATIONS, 0)
            stats = {t: ingest(db, folder, t, ids, key, shift_key, norms, progress) for t in FIELDS}
            if progress:
                progress("finalizing", sum(t["input_rows"] for t in stats.values()))
            db.execute("""CREATE TABLE rejections AS SELECT source_file, reason, count(*) row_count
                       FROM rejection_rows GROUP BY ALL ORDER BY source_file, reason""")
            summary = [dict(zip(("source_file", "reason", "row_count"), r))
                       for r in db.execute("SELECT * FROM rejections").fetchall()]
            result = dict(run_id=run_id, normalization_version=VERSION, research_count=db.execute(RESEARCH).fetchone()[0], tables=stats,
                          rejections=summary, dates_shifted=shift, normalization_stats=norms)
        result["duration_seconds"] = round(time.monotonic() - started, 3)
        with tempfile.TemporaryDirectory(dir=report.parent) as report_tmp:
            staged = Path(report_tmp) / "report.json"
            staged.write_text(json.dumps(result, indent=2) + "\n")
            path.replace(output)
            staged.replace(report)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", required=True, type=Path)
    parser.add_argument("--output-db", type=Path, default=Path("outputs/clean.duckdb"))
    parser.add_argument("--report-out", type=Path, default=Path("outputs/pipeline_report.json"))
    parser.add_argument("--shift-dates", action="store_true")
    args = parser.parse_args()
    try:
        run(args.input_dir, args.output_db, args.report_out, args.shift_dates)
    except Exception:
        parser.exit(1, "Pipeline failed. Check input format and output paths.\n")
