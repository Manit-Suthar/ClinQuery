"""Run with python scripts/demo_bad_inputs.py from the project environment."""
import csv
import json
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from src.api import SUPPRESSED, app
from src.pipeline import run

MARKERS = ("DEMO-SUBJECT-", "GHOST-999", "InventedDemoName", "DEMO-SSN", "Demo Address")
BAD = {"wrong_hba1c_unit": "HbA1c in mmol/mol", "invalid_date": "Impossible calendar date",
       "unknown_patient": "Unknown patient reference", "non_numeric_hba1c": "Pending HbA1c value"}


def build(folder):
    ids = [f"{MARKERS[0]}{i}" for i in range(10)]
    inputs = {
        "patients": (["Id", "BIRTHDATE", "DEATHDATE", "FIRST", "SSN", "ADDRESS"],
                     [(p, "2000-02-01", "", *MARKERS[2:]) for p in ids]),
        "conditions": (["PATIENT", "START", "STOP", "CODE"],
                       [(p, "2024-01-01", "", "44054006") for p in ids]
                       + [(ids[0], "2024-01-01", "", "99910001")]),
        "medications": (["PATIENT", "START", "STOP", "CODE", "DESCRIPTION"],
                        [(p, "2023-01-01", "", "860975", "Metformin") for p in ids]),
        "observations": (["PATIENT", "DATE", "CODE", "VALUE", "UNITS"],
                         [(p, "2023-01-02", "4548-4", "5.8", "%") for p in ids]
                         + [(p, "2023-01-03T01:00:00Z", "999100-1", "12.5", "mg/L") for p in ids]
                         + [(ids[0], "2023-02-01", "4548-4", "8", "mmol/mol"),
                            (ids[0], "2023-02-30", "4548-4", "8", "%"),
                            (MARKERS[1], "2023-02-01", "4548-4", "8", "%"),
                            (ids[0], "2023-02-01", "4548-4", "pending", "%")]),
    }
    for table, (header, rows) in inputs.items():
        with (folder / (table + ".csv")).open("w", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(header)
            writer.writerows(rows)
    db, report = folder / "demo.duckdb", folder / "report.json"
    run(folder, db, report)
    return {"CLINQUERY_DB": str(db), "CLINQUERY_REPORT": str(report)}


def main():
    with tempfile.TemporaryDirectory() as tmp:
        paths = build(Path(tmp))
        with patch.dict(os.environ, paths), TestClient(app) as client:
            responses = [client.get(path) for path in ("/health", "/stats", "/research-question", "/codes")]
            attack = client.post("/query", json={"diagnosis_code": "99910001"})
            for response in [*responses, attack]:
                response.raise_for_status()
            caught = {r["reason"]: r["row_count"] for r in responses[1].json()["rejections"]}
            contents = b"".join(Path(path).read_bytes() for path in paths.values())
            contents += b"".join(r.content for r in [*responses, attack])
            if any(marker.encode() in contents for marker in MARKERS):
                raise RuntimeError("Privacy marker detected")
            if "--json" not in sys.argv and (caught != dict.fromkeys(BAD, 1) or attack.json() != SUPPRESSED):
                raise RuntimeError("Unexpected demo outcome")
            if "--json" in sys.argv:
                actions = {
                    "wrong_hba1c_unit": "Required percent units and rejected the row.",
                    "invalid_date": "Rejected February 30 during calendar validation.",
                    "unknown_patient": "Rejected the observation with no matching patient.",
                    "non_numeric_hba1c": "Rejected the nonnumeric measurement.",
                }
                tests = []
                for reason, label in BAD.items():
                    passed = caught.get(reason) == 1
                    tests.append(dict(name=reason, injected=label,
                                      handled=actions[reason] if passed else "Expected rejection missing or repeated.",
                                      status="caught" if passed else "failed"))
                hidden = attack.json() == SUPPRESSED
                tests.append(dict(name="privacy_threshold", injected="Rare diagnosis query",
                                  handled="Withheld the small cohort count." if hidden else "Unexpected privacy response.",
                                  status="suppressed" if hidden else "failed"))
                print(json.dumps(dict(tests=tests, pii_leak_detected=False)))
                return
            for reason, label in BAD.items():
                print(f"{label} — rejected ({reason})")
            print("Small-cohort query — suppressed")
            print("Fake PII markers in output database, report and API responses — zero")


if __name__ == "__main__":
    main()
