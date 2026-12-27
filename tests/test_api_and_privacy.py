import subprocess
import sys
from pathlib import Path

import duckdb
import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.demo_bad_inputs import BAD, MARKERS, build
from src.api import SUPPRESSED, app


@pytest.fixture
def service(tmp_path, monkeypatch):
    paths = build(tmp_path)
    for key, value in paths.items():
        monkeypatch.setenv(key, value)
    with TestClient(app) as client:
        yield client, paths


def test_endpoints_and_privacy(service):
    client, paths = service
    responses = [client.get(path) for path in ("/health", "/stats", "/research-question", "/codes")]
    assert all(r.status_code == 200 for r in responses)
    health, stats, research, codes = [r.json() for r in responses]
    assert health == {"status": "ok"}
    assert stats["normalization_stats"] == dict(timestamp_rows=10, blank_optional_date_rows=31,
        metformin_rows=10, hba1c_unit_pass_rows=10, free_text_values_removed=0)
    assert set(r["reason"] for r in stats["rejections"]) == set(BAD)
    assert research["patient_count"] == 10 and list(research["funnel"].values()) == [10]*4
    assert codes["diagnosis_codes"] == [{"code": "44054006", "patient_count": 10}]
    for payload, expected in [
        ({"diagnosis_code": "44054006", "drug_name": "METFORMIN", "lab_code": "demo-lab",
          "lab_operator": "=", "lab_value": 12.5, "require_lab_after_drug": True,
          "min_age_at_drug": 22}, {"patient_count": 10}),
        ({"drug_code": "860975", "min_age_at_drug": 23}, SUPPRESSED),
        ({"diagnosis_code": "rare-demo"}, SUPPRESSED),
        ({"diagnosis_code": "absent"}, SUPPRESSED),
    ]:
        response = client.post("/query", json=payload)
        responses.append(response)
        assert response.status_code == 200 and response.json() == expected
    invalid = client.post("/query", json={"lab_operator": MARKERS[2], "lab_value": 3})
    assert invalid.status_code == 422
    with duckdb.connect(paths["CLINQUERY_DB"]) as db:
        ledgers = [db.execute(f"SELECT * FROM {table}").fetchall()
                   for table in ("rejections", "rejection_rows")]
        db.execute("DELETE FROM observations WHERE patient=(SELECT min(Id) FROM patients)")
    suppressed = client.get("/research-question")
    assert suppressed.json() == SUPPRESSED
    data = repr(ledgers).encode() + Path(paths["CLINQUERY_REPORT"]).read_bytes()
    data += b"".join(r.content for r in [*responses, invalid, suppressed])
    assert all(marker.encode() not in data for marker in MARKERS)


def test_demo():
    result = subprocess.run([sys.executable, ROOT / "scripts/demo_bad_inputs.py"],
                            check=True, capture_output=True, text=True)
    assert all(reason in result.stdout for reason in BAD)
    assert "suppressed" in result.stdout and "— zero" in result.stdout
    assert all(marker not in result.stdout + result.stderr for marker in MARKERS)
