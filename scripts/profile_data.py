"""Print source quality counts without emitting source field values."""
import argparse
from pathlib import Path

import duckdb

FILES = ("patients.csv", "conditions.csv", "medications.csv", "observations.csv")


def profile(folder):
    with duckdb.connect() as db:
        for name in FILES:
            path = str(folder / name)
            total = db.execute("SELECT count(*) FROM read_csv(?, all_varchar=true)", [path]).fetchone()[0]
            distinct = db.execute(
                "SELECT count(*) FROM (SELECT DISTINCT * FROM read_csv(?, all_varchar=true))", [path]
            ).fetchone()[0]
            print(f"{name} | Rows {total:,} | Exact duplicates {total - distinct:,}")
        aggregate_checks = (
            ("conditions.csv", "CODE = '44054006'", "Type 2 diabetes rows"),
            ("medications.csv", "CODE = '860975' OR regexp_matches(DESCRIPTION, '\\bmetformin\\b', 'i')",
             "Metformin rows"),
            ("observations.csv", "CODE = '4548-4'", "HbA1c rows"),
        )
        for name, predicate, label in aggregate_checks:
            count = db.execute(
                f"SELECT count(*) FROM read_csv(?, all_varchar=true) WHERE {predicate}",
                [str(folder / name)],
            ).fetchone()[0]
            print(f"{label}: {count:,}")

        for name in FILES[1:]:
            orphans = db.execute(
                """SELECT count(*) FROM read_csv(?, all_varchar=true) child WHERE NOT EXISTS (
                       SELECT 1 FROM read_csv(?, all_varchar=true) p WHERE p.Id = child.PATIENT
                   )""",
                [str(folder / name), str(folder / "patients.csv")],
            ).fetchone()[0]
            print(f"{name} | Orphan rows: {orphans:,}")



if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input_dir", type=Path)
    args = parser.parse_args()
    try:
        profile(args.input_dir)
    except (OSError, duckdb.Error):
        parser.exit(1, "Could not profile the input. Check the CSV layout and path.\n")
