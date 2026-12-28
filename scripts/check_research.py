"""Independently cross-check the official count on the supplied source layout."""
import argparse
import csv
import re
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path


def rows(folder, table):
    with (folder / f"{table}.csv").open(encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream, strict=True)


def day(value):
    return date.fromisoformat(value[:10])


def check(folder):
    births = {row["Id"]: day(row["BIRTHDATE"]) for row in rows(folder, "patients")}
    diagnosed = {
        row["PATIENT"] for row in rows(folder, "conditions")
        if row["CODE"] == "44054006" and row["PATIENT"] in births
    }
    first = {}
    for row in rows(folder, "medications"):
        patient = row["PATIENT"]
        if patient in diagnosed and (
            row["CODE"] == "860975" or re.search(r"\bmetformin\b", row["DESCRIPTION"], re.I)
        ):
            start = day(row["START"])
            first[patient] = min(first.get(patient, start), start)

    adults = {}
    for patient, start in first.items():
        birth = births[patient]
        try:
            adult = birth.replace(year=birth.year + 18)
        except ValueError:
            adult = birth.replace(year=birth.year + 18, day=28)
        if start >= adult:
            adults[patient] = start

    qualified = set()
    for row in rows(folder, "observations"):
        patient = row["PATIENT"]
        if patient not in adults or row["CODE"] != "4548-4" or row["UNITS"].strip() != "%":
            continue
        try:
            value = Decimal(row["VALUE"])
            if value.is_finite() and value > Decimal("5.7") and day(row["DATE"]) > adults[patient]:
                qualified.add(patient)
        except (ValueError, InvalidOperation):
            continue
    return {stage: len(cohort) for stage, cohort in [
        ("patients", births), ("diagnosed", diagnosed), ("first_metformin", first),
        ("adults", adults), ("qualified", qualified),
    ]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", required=True, type=Path)
    args = parser.parse_args()
    try:
        counts = check(args.input_dir)
    except (OSError, ValueError, KeyError, TypeError, csv.Error):
        parser.exit(1, "Could not check the source files. Verify the headers and dates.\n")
    for label, count in counts.items():
        print(f"{label}: {count}")
