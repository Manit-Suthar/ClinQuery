import csv
import json
import subprocess
import sys
from pathlib import Path

import duckdb
import pytest


SCRIPT = Path(__file__).resolve().parents[1] / "src" / "pipeline.py"


def write_csv(folder, name, header, rows):
    with (folder / (name + ".csv")).open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(header.split())
        writer.writerows(rows)


@pytest.mark.parametrize("shift", [False, True])
def test_clinical_pipeline(tmp_path, monkeypatch, shift):
    monkeypatch.setenv("CLINQUERY_HMAC_KEY", "fixture-only-key")
    patients, conditions, medications, observations = [], [], [], []
    for i, (birth, lab_day, value) in enumerate([
        ("2006-03-01", "02", "5.8"),  # turns 18 on first prescription
        ("2006-03-02", "02", "5.8"),  # turns 18 after first prescription
        ("1980-01-01", "01", "5.8"),  # same source day despite timezone
        ("1980-01-01", "02", "5.7"),
    ]):
        pid = f"fictional-subject-{i}"
        patients.append((pid, birth, "", "ImaginaryFirstname", "ImaginarySurname", "fake-ssn"))
        conditions.append((pid, "2025-01-01", "", "44054006"))
        medications.extend([(pid, "2024-03-10", "", "860975", "test tablet"),
                            (pid, "2024-03-01T00:10:00+10:00", "", "999100", "metformin XR")])
        observations.append((pid, f"2024-03-{lab_day}T23:59:00-08:00", "4548-4", value, "%"))
    pid = patients[0][0]
    observations.extend([observations[0], (pid, "2024-03-03", "4548-4", "7", "%"),
                         ("unlinked-fixture", "2024-03-02", "4548-4", "6", "%"),
                         (pid, "2024-03-02", "4548-4", "6", "mmol/mol"),
                         (pid, "2024-02-30", "4548-4", "6", "%"),
                         (pid, "2024-03-02", "4548-4", "NaN", "%")])
    write_csv(tmp_path, "patients", "Id BIRTHDATE DEATHDATE FIRST LAST SSN", patients)
    write_csv(tmp_path, "conditions", "PATIENT START STOP CODE", conditions)
    write_csv(tmp_path, "medications", "PATIENT START STOP CODE DESCRIPTION", medications)
    write_csv(tmp_path, "observations", "PATIENT DATE CODE VALUE UNITS", observations)
    db, report = tmp_path / "clean.db", tmp_path / "report.json"
    subprocess.run([sys.executable, SCRIPT, "--input-dir", tmp_path, "--output-db", db,
                    "--report-out", report] + (["--shift-dates"] if shift else []), check=True)
    result = json.loads(report.read_text())
    assert result["research_count"] == 1
    reasons = ["exact_duplicate", "unknown_patient", "wrong_hba1c_unit", "invalid_date",
               "non_numeric_hba1c"]
    assert result["rejections"] == [dict(source_file="observations.csv", reason=r, row_count=1)
                                    for r in sorted(reasons)]
    assert result["tables"]["observations"] == dict(input_rows=10, accepted_rows=5, rejected_rows=5)
    with duckdb.connect(str(db), read_only=True) as con:
        cells = []
        for (table,) in con.execute("SHOW TABLES").fetchall():
            cells.extend(con.execute(f"SELECT * FROM {table}").fetchall())
        assert con.execute("SELECT row_number FROM rejection_rows ORDER BY 1").fetchall() == [
            (6,), (8,), (9,), (10,), (11,)]
        assert con.execute("SELECT count(*) FROM medications WHERE generic_name='metformin'").fetchone() == (8,)
        assert con.execute('SELECT count(*) FROM patients WHERE BIRTHDATE IN '
                           "('1980-01-01','2006-03-01','2006-03-02')").fetchone()[0] == (0 if shift else 4)
    contents = db.read_bytes() + report.read_bytes() + repr(cells).encode()
    for marker in ("fictional-subject-", "unlinked-fixture", "ImaginaryFirstname",
                   "ImaginarySurname", "fake-ssn", "fixture-only-key"):
        assert marker.encode() not in contents
