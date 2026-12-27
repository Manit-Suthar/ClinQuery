"""Build a deidentified clinical DuckDB from four source CSVs."""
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
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path

import duckdb


# Allowlist output columns. Free-text descriptions and encounter IDs stay private.
FIELDS = {
    "patients": ("Id", "BIRTHDATE", "DEATHDATE", "adult_date"),
    "conditions": ("PATIENT", "START", "STOP", "CODE"),
    "medications": ("PATIENT", "START", "STOP", "CODE", "generic_name"),
    "observations": ("PATIENT", "DATE", "CODE", "VALUE", "UNITS", "above_threshold"),
}
DATES = {"BIRTHDATE", "DEATHDATE", "START", "STOP", "DATE", "adult_date"}
RESEARCH = """
WITH first_rx AS (
    SELECT patient, min(start) AS first_day FROM medications
    WHERE generic_name = 'metformin' GROUP BY patient
)
SELECT count(*) FROM first_rx f JOIN patients p ON p.Id = f.patient
WHERE p.adult_date <= f.first_day
AND EXISTS (SELECT 1 FROM conditions c WHERE c.patient=f.patient AND c.code='44054006')
AND EXISTS (SELECT 1 FROM observations o WHERE o.patient=f.patient
            AND o.code='4548-4' AND o.units='%' AND o.above_threshold
            AND o.date > f.first_day)
"""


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


def clean(table, row, identities, key, shift):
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
        offset = int(token[:8], 16) % 731 - 365 if shift else 0
    else:
        token, offset = identities[raw]

    try:
        for col in FIELDS[table]:
            if col in DATES and col != "adult_date":
                if not row[col] and col in ("STOP", "DEATHDATE"):
                    row[col] = None
                else:
                    row[col] = calendar_day(row[col])
        if table == "patients":
            birth = row["BIRTHDATE"]
            year = birth.year + 18
            day = min(birth.day, calendar.monthrange(year, birth.month)[1])
            row["adult_date"] = date(year, birth.month, day)
        for col in DATES.intersection(row):
            if row[col] is not None:
                row[col] += timedelta(days=offset)
    except (ValueError, OverflowError):
        raise Rejected("invalid_date") from None

    if table == "medications":
        row["generic_name"] = generic_name(row["CODE"], row["DESCRIPTION"])
    if table == "observations":
        row["above_threshold"] = None
        if row["CODE"] == "4548-4":
            if row["UNITS"].strip() != "%":
                raise Rejected("wrong_hba1c_unit")
            try:
                value = Decimal(row["VALUE"])
                if not value.is_finite():
                    raise InvalidOperation
            except InvalidOperation:
                raise Rejected("non_numeric_hba1c") from None
            row["above_threshold"] = value > Decimal("5.7")
            row["UNITS"] = "%"
        elif row.get("TYPE", "").lower() != "numeric":
            row["VALUE"] = None  # Suppress free-text observation values.
    if table == "patients":
        identities[raw] = token, offset
    row[id_col] = token
    return tuple(row[c] for c in FIELDS[table])


def flush(db, table, batch):
    if batch:
        selects = ", ".join("unnest(?)" for _ in batch[0])
        db.execute(f"INSERT INTO {table} SELECT {selects}", list(zip(*batch)))
        batch.clear()


def ingest(db, folder, table, identities, key, shift):
    fields = FIELDS[table]
    types = ["DATE" if c in DATES else "BOOLEAN" if c == "above_threshold"
             else "VARCHAR" for c in fields]
    columns = ", ".join(f'"{c}" {t}' for c, t in zip(fields, types))
    db.execute(f"CREATE TABLE {table} ({columns})")
    filename = table + ".csv"
    batch, rejected = [], []
    stats = dict(input_rows=0, accepted_rows=0, rejected_rows=0)
    with (folder / filename).open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream, strict=True)
        header = next(reader, [])
        required = set(fields) - {"adult_date", "above_threshold", "generic_name"}
        if table == "medications":
            required.add("DESCRIPTION")
        if not required.issubset(header) or len(set(header)) != len(header):
            raise ValueError("invalid_header")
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
                    batch.append(clean(table, dict(zip(header, values)), identities, key, shift))
                    stats["accepted_rows"] += 1
                except Rejected as exc:
                    rejected.append((filename, number, str(exc)))
                    stats["rejected_rows"] += 1
                if len(batch) >= 8192:
                    flush(db, table, batch)
                if len(rejected) >= 8192:
                    flush(db, "rejection_rows", rejected)
        finally:
            seen.close()
    flush(db, table, batch)
    flush(db, "rejection_rows", rejected)
    return stats


def run(folder, output, report, shift=False):
    targets = [output.resolve(), report.resolve()]
    inputs = {(folder / (t + ".csv")).resolve() for t in FIELDS}
    if targets[0] == targets[1] or inputs.intersection(targets):
        raise ValueError("overlapping_paths")
    for path in targets:
        path.parent.mkdir(parents=True, exist_ok=True)
    secret = os.environ.get("CLINQUERY_HMAC_KEY")
    key = secret.encode() if secret else secrets.token_bytes(32)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        path = Path(tmp) / "clean.duckdb"
        with duckdb.connect(str(path)) as db:
            db.execute("CREATE TABLE rejection_rows(source_file VARCHAR,row_number BIGINT,reason VARCHAR)")
            ids = {}
            stats = {t: ingest(db, folder, t, ids, key, shift) for t in FIELDS}
            db.execute("""CREATE TABLE rejections AS SELECT source_file, reason, count(*) row_count
                       FROM rejection_rows GROUP BY ALL ORDER BY source_file, reason""")
            summary = [dict(zip(("source_file", "reason", "row_count"), r))
                       for r in db.execute("SELECT * FROM rejections").fetchall()]
            result = dict(research_count=db.execute(RESEARCH).fetchone()[0], tables=stats,
                          rejections=summary, dates_shifted=shift)
        with tempfile.TemporaryDirectory(dir=report.parent) as report_tmp:
            staged = Path(report_tmp) / "report.json"
            staged.write_text(json.dumps(result, indent=2) + "\n")
            path.replace(output)
            staged.replace(report)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for flag in ("input-dir", "output-db", "report-out"):
        parser.add_argument("--" + flag, required=True, type=Path)
    parser.add_argument("--shift-dates", action="store_true")
    args = parser.parse_args()
    try:
        run(args.input_dir, args.output_db, args.report_out, args.shift_dates)
    except Exception:
        parser.exit(1, "Pipeline failed. Check input format and output paths.\n")
