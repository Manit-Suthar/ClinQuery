import csv
import json
import secrets
import sys
from datetime import date
from pathlib import Path

import duckdb
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from src.api import SUPPRESSED, app
from src.pipeline import run
from test_pipeline import write_csv


def write_cohort(folder, size=1, *, birth="1980-01-01", diagnosis="44054006",
                 start="2022-05-10", lab_date="2022-05-11", rare_codes=False,
                 orphan=None):
    patients = [f"fictional-edge-{index}" for index in range(size)]
    conditions = [(patient, start, "", diagnosis) for patient in patients]
    medications = [(patient, start, "", "860975", "Metformin") for patient in patients]
    observations = [(patient, lab_date, "4548-4", "5.8", "%") for patient in patients]
    if rare_codes:
        for day in ("2022-05-12", "2022-05-13"):
            conditions.extend((patient, day, "", "99910001") for patient in patients[:9])
            medications.extend((patient, day, "", "99910002", "Fictional drug")
                               for patient in patients[:9])
            observations.extend((patient, day, "999100-1", "2", "mg/L")
                                for patient in patients[:9])
    if orphan:
        conditions.append((orphan, start, "", diagnosis))
        medications.append((orphan, start, "", "860975", "Fictional private description"))
        observations.append((orphan, lab_date, "4548-4", "5.8", "%"))
    write_csv(folder, "patients", "Id BIRTHDATE DEATHDATE",
              [(patient, birth, "") for patient in patients])
    write_csv(folder, "conditions", "PATIENT START STOP CODE", conditions)
    write_csv(folder, "medications", "PATIENT START STOP CODE DESCRIPTION", medications)
    write_csv(folder, "observations", "PATIENT DATE CODE VALUE UNITS", observations)
    return patients


def build(folder, name="edge"):
    db = folder / f"{name}.duckdb"
    report = folder / f"{name}.json"
    run(folder, db, report)
    return db, report


@pytest.fixture
def edge_client(tmp_path, monkeypatch):
    write_cohort(tmp_path, size=10, rare_codes=True)
    db, report = build(tmp_path)
    monkeypatch.setenv("CLINQUERY_DB", str(db))
    monkeypatch.setenv("CLINQUERY_REPORT", str(report))
    with TestClient(app) as client:
        yield client


def test_query_suppresses_exactly_nine_patients(edge_client):
    response = edge_client.post("/query", json={"diagnosis_code": "99910001"})
    assert response.status_code == 200
    assert response.json() == SUPPRESSED


def test_code_catalog_requires_ten_distinct_patients_for_each_code_type(edge_client):
    response = edge_client.get("/codes")
    assert response.status_code == 200
    catalog = response.json()
    # Each rare code has 18 accepted records across nine distinct patients.
    for category, common, rare in [
        ("diagnosis_codes", "44054006", "99910001"),
        ("drug_codes", "860975", "99910002"),
        ("lab_codes", "4548-4", "999100-1"),
    ]:
        counts = {entry["code"]: entry["patient_count"] for entry in catalog[category]}
        assert counts[common] == 10
        assert rare not in counts


def test_prediabetes_alone_is_excluded_from_official_count(tmp_path, monkeypatch):
    patients = write_cohort(tmp_path, size=11)
    conditions = [(patients[0], "2022-05-10", "", "15777000")]
    conditions.extend((patient, "2022-05-10", "", "44054006") for patient in patients[1:])
    write_csv(tmp_path, "conditions", "PATIENT START STOP CODE", conditions)
    db, report = build(tmp_path)
    assert json.loads(report.read_text())["research_count"] == 10
    monkeypatch.setenv("CLINQUERY_DB", str(db))
    with TestClient(app) as client:
        response = client.get("/research-question")
    assert response.status_code == 200
    assert response.json() == {
        "patient_count": 10,
        "funnel": {"diagnosed": 10, "first_rx": 10, "adults": 10, "qualified": 10},
    }


@pytest.mark.parametrize(("lab_day", "expected"), [(10, 0), (11, 1)], ids=["same-day", "next-day"])
def test_utc_timestamps_use_written_calendar_day(tmp_path, lab_day, expected):
    write_cohort(tmp_path, start="2022-05-10T23:55:00Z",
                 lab_date=f"2022-05-{lab_day}T00:05:00Z")
    db, report = build(tmp_path)
    with duckdb.connect(str(db), read_only=True) as con:
        assert con.execute("SELECT start FROM medications").fetchone() == (date(2022, 5, 10),)
        assert con.execute("SELECT date FROM observations").fetchone() == (date(2022, 5, lab_day),)
    assert json.loads(report.read_text())["research_count"] == expected


@pytest.mark.parametrize(("start_day", "age", "expected"), [(27, 17, 0), (28, 18, 1)],
                         ids=["before-anniversary", "on-anniversary"])
def test_february_29_uses_february_28_anniversary(tmp_path, start_day, age, expected):
    write_cohort(tmp_path, birth="2000-02-29", start=f"2018-02-{start_day}",
                 lab_date="2018-03-01")
    db, report = build(tmp_path)
    with duckdb.connect(str(db), read_only=True) as con:
        assert con.execute("SELECT adult_date FROM patients").fetchone() == (date(2018, 2, 28),)
        assert con.execute("SELECT age_at_start FROM medications").fetchone() == (age,)
    assert json.loads(report.read_text())["research_count"] == expected


def test_hmac_key_controls_pseudonyms_without_leaking(tmp_path, monkeypatch):
    write_cohort(tmp_path, size=2, orphan="fictional-hmac-orphan")
    first_key, second_key = (secrets.token_hex(24) for _ in range(2))
    pseudonyms = []
    for name, key in [("first", first_key), ("repeat", first_key), ("other", second_key)]:
        monkeypatch.setenv("CLINQUERY_HMAC_KEY", key)
        db, report = build(tmp_path, name)
        with duckdb.connect(str(db), read_only=True) as con:
            ids = set(con.execute("SELECT Id FROM patients").fetchall())
            assert len(ids) == 2
            for table in ("conditions", "medications", "observations"):
                assert set(con.execute(f"SELECT PATIENT FROM {table}").fetchall()) == ids
            ledgers = [con.execute(f"SELECT * FROM {table}").fetchall()
                       for table in ("rejection_rows", "rejections")]
        pseudonyms.append(ids)
        artifacts = report.read_text() + repr(ledgers)
        if first_key in artifacts or second_key in artifacts:
            pytest.fail("A generated fixture key appeared in a report or rejection ledger.")

    assert pseudonyms[0] == pseudonyms[1]
    assert pseudonyms[0].isdisjoint(pseudonyms[2])


def test_every_child_table_rejects_orphan_with_safe_row_reference(tmp_path):
    orphan = "fictional-unlinked-patient"
    write_cohort(tmp_path, orphan=orphan)
    db, report = build(tmp_path)
    report_text = report.read_text()
    stats = json.loads(report_text)
    children = ("conditions", "medications", "observations")
    with duckdb.connect(str(db), read_only=True) as con:
        ledger = con.execute(
            "SELECT * FROM rejection_rows ORDER BY source_file"
        ).fetchall()
        summary = con.execute("SELECT * FROM rejections ORDER BY source_file").fetchall()
        for table in children:
            assert con.execute(f"SELECT count(*) FROM {table}").fetchone() == (1,)
            assert stats["tables"][table] == {
                "input_rows": 2, "accepted_rows": 1, "rejected_rows": 1,
            }
    assert ledger == [(f"{table}.csv", 3, "unknown_patient") for table in children]
    assert summary == [(f"{table}.csv", "unknown_patient", 1) for table in children]
    assert stats["rejections"] == [
        {"source_file": file, "reason": reason, "row_count": count}
        for file, reason, count in summary
    ]
    assert not any(marker in report_text + repr(ledger) + repr(summary)
                   for marker in (orphan, "fictional-edge-0", "Fictional private description"))


@pytest.mark.parametrize("field", ["diagnosis_code", "drug_name", "lab_code", "lab_unit"])
def test_sql_like_filter_is_treated_as_literal_data(edge_client, field):
    response = edge_client.post("/query", json={field: "' OR 1=1 --"})
    assert response.status_code == 200
    assert response.json() == SUPPRESSED


@pytest.mark.parametrize(("payload", "status"), [
    ({"lab_code": "4548-4", "lab_operator": "!=", "lab_value": 5.7}, 422),
    ({"lab_code": "4548-4", "lab_operator": "LIKE", "lab_value": 5.7}, 422),
    ({"lab_code": "4548-4", "lab_operator": ">"}, 422),
    ({"lab_code": "4548-4", "lab_value": 5.7}, 422),
    ({"lab_operator": ">", "lab_value": 5.7}, 400),
], ids=["not-equal", "like", "missing-value", "missing-operator", "missing-code"])
def test_query_rejects_invalid_comparisons(edge_client, payload, status):
    response = edge_client.post("/query", json=payload)
    assert response.status_code == status
    expected = "Invalid query filters." if status == 422 else "Specify lab_code for numeric comparisons."
    assert response.json() == {"detail": expected}


def test_official_and_generic_queries_agree_at_sub_float_precision(tmp_path, monkeypatch):
    patients = write_cohort(tmp_path, size=11)
    observations = [(patient, "2022-05-11", "4548-4", "5.70000000000000001", "%")
                    for patient in patients[:10]]
    observations.append((patients[-1], "2022-05-11", "4548-4", "5.7", "%"))
    write_csv(tmp_path, "observations", "PATIENT DATE CODE VALUE UNITS", observations)
    db, report = build(tmp_path)
    monkeypatch.setenv("CLINQUERY_DB", str(db))
    assert json.loads(report.read_text())["research_count"] == 10
    filters = {
        "diagnosis_code": "44054006", "drug_name": "metformin",
        "min_age_at_drug": 18, "lab_code": "4548-4", "lab_unit": "%",
        "lab_operator": ">", "lab_value": 5.7, "require_lab_after_drug": True,
    }
    with TestClient(app) as client:
        official = client.get("/research-question")
        generic = client.post("/query", json=filters)
    assert official.status_code == generic.status_code == 200
    assert official.json()["patient_count"] == generic.json()["patient_count"] == 10


def test_stats_refuses_mismatched_runs_and_recovers(tmp_path, monkeypatch):
    write_cohort(tmp_path, size=10)
    db, _ = build(tmp_path, "first")
    _, other_report = build(tmp_path, "second")
    monkeypatch.setenv("CLINQUERY_DB", str(db))
    monkeypatch.setenv("CLINQUERY_REPORT", str(other_report))
    with TestClient(app) as client:
        assert client.get("/stats").status_code == 503
        monkeypatch.setenv("CLINQUERY_REPORT", str(tmp_path / "first.json"))
        assert client.get("/stats").json()["tables"]["patients"]["accepted_rows"] == 10


def test_pipeline_rejects_metadata_with_unexpected_text(tmp_path, monkeypatch):
    patients = write_cohort(tmp_path, size=10)
    marker = "Fictional street address"
    write_csv(tmp_path, "conditions", "PATIENT START STOP CODE",
              [(patient, "2022-05-10", "", marker) for patient in patients])
    write_csv(tmp_path, "observations", "PATIENT DATE CODE VALUE UNITS",
              [(patient, "2022-05-11", "999100-1", "2", marker) for patient in patients])
    db, report = build(tmp_path)
    monkeypatch.setenv("CLINQUERY_DB", str(db))
    report_text = report.read_text()
    assert json.loads(report_text)["rejections"] == [
        {"source_file": "conditions.csv", "reason": "invalid_code", "row_count": 10},
        {"source_file": "observations.csv", "reason": "unsafe_unit", "row_count": 10},
    ]
    with duckdb.connect(str(db), read_only=True) as con:
        assert con.execute("SELECT count(*) FROM conditions").fetchone() == (0,)
        assert con.execute("SELECT count(*) FROM observations").fetchone() == (0,)
    with TestClient(app) as client:
        codes = client.get("/codes")
    assert codes.status_code == 200
    assert marker not in report_text + codes.text
    assert codes.json()["lab_codes"] == []


def test_bad_csv_does_not_replace_a_working_pair(tmp_path):
    write_cohort(tmp_path)
    db, report = build(tmp_path)
    original = (db.read_bytes(), report.read_bytes())
    (tmp_path / "observations.csv").write_text(
        'PATIENT,DATE,CODE,VALUE,UNITS\n"unterminated\n'
    )
    with pytest.raises(csv.Error):
        run(tmp_path, db, report)
    assert (db.read_bytes(), report.read_bytes()) == original


def test_date_shifting_preserves_all_dates_as_one_patient_offset(tmp_path, monkeypatch):
    write_cohort(tmp_path, birth="2000-02-29", start="2018-02-28", lab_date="2018-03-01")
    monkeypatch.setenv("CLINQUERY_HMAC_KEY", secrets.token_hex(24))
    plain, _ = build(tmp_path)
    shifted = tmp_path / "shifted.duckdb"
    result = run(tmp_path, shifted, tmp_path / "shifted.json", shift=True)
    assert result["research_count"] == 1

    def patient_dates(path):
        with duckdb.connect(str(path), read_only=True) as con:
            return con.execute("""
                SELECT p.Id, p.birthdate, p.adult_date, c.start, m.start, o.date, m.age_at_start
                FROM patients p JOIN conditions c ON c.patient = p.Id
                JOIN medications m ON m.patient = p.Id JOIN observations o ON o.patient = p.Id
            """).fetchone()

    original, moved = patient_dates(plain), patient_dates(shifted)
    assert original[0] == moved[0]
    assert original[-1] == moved[-1] == 18
    offsets = {(after - before).days for before, after in zip(original[1:-1], moved[1:-1])}
    assert len(offsets) == 1
    assert -365 <= offsets.pop() <= 365


def test_globulin_conversion_preserves_measurement_and_decimal_precision(tmp_path):
    patients = write_cohort(tmp_path)
    write_csv(tmp_path, "observations", "PATIENT DATE CODE VALUE UNITS",
              [(patients[0], "2022-05-11", "10834-0", "0.123456789012345678901234567890", "g/dL"),
               (patients[0], "2022-05-12", "33914-3", "80", "mL/min"),
               (patients[0], "2022-05-13", "33914-3", "80", "mL/min/{1.73_m2}")])
    db, report = build(tmp_path)
    with duckdb.connect(str(db), read_only=True) as con:
        assert con.execute("SELECT VALUE, UNITS FROM observations WHERE code='10834-0'").fetchone() == (
            "1.23456789012345678901234567890", "g/L",
        )
        assert con.execute("SELECT count(DISTINCT units) FROM observations WHERE code='33914-3'").fetchone() == (2,)
    assert json.loads(report.read_text())["normalization_stats"]["lab_converted_rows"] == 1


def test_advanced_query_combines_diagnosis_window_and_observation_count(edge_client):
    query = dict(diagnosis_codes=["44054006", "99910001"], drug_name="metformin",
                 lab_code="4548-4", lab_operator=">", lab_value="5.79",
                 require_lab_after_drug=True, max_days_after_drug=1)
    assert edge_client.post("/query", json=query).json()["patient_count"] == 10
    assert edge_client.post("/query", json={**query, "diagnosis_mode": "all"}).json() == SUPPRESSED
    assert edge_client.post("/query", json={**query, "min_observations": 2}).json() == SUPPRESSED
    assert edge_client.post("/query", json={**query, "require_lab_after_drug": False}).status_code == 422
    result = edge_client.get("/catalog", params={"search": "metformin"}).json()
    assert [(r["code"], r["patient_count"]) for r in result["concepts"]] == [("860975", 10)]


def test_pipeline_studio_protects_and_activates_a_real_candidate(tmp_path, monkeypatch):
    import time

    from src import studio

    data = tmp_path / "inputs"
    data.mkdir()
    write_cohort(data, size=10)
    monkeypatch.setenv("CLINQUERY_STUDIO_ROOT", str(data))
    token = secrets.token_hex(16)
    monkeypatch.setenv("CLINQUERY_STUDIO_TOKEN", token)
    monkeypatch.setattr(studio, "_jobs", {})
    monkeypatch.setattr(studio, "_active", None)
    headers = {"X-ClinQuery-Studio-Token": token}
    with TestClient(app, client=("127.0.0.1", 12345)) as client:
        assert client.get("/pipeline/datasets").status_code == 403
        assert client.get("/pipeline/datasets", headers=headers | {"Origin": "https://example.invalid"}).status_code == 403
        assert client.post("/pipeline/runs", headers=headers, json={"dataset": "../"}).status_code == 404
        assert client.get("/pipeline/datasets", headers=headers).json() == {"datasets": ["root"]}
        response = client.post("/pipeline/runs", headers=headers, json={"dataset": "root", "shift_dates": True})
        assert response.status_code == 202
        identifier = response.json()["id"]
        for _ in range(100):
            job = client.get(f"/pipeline/runs/{identifier}", headers=headers).json()
            if job["state"] != "running":
                break
            time.sleep(.02)
        assert job["state"] == "ready"
        assert client.post(f"/pipeline/runs/{identifier}/activate", headers=headers).status_code == 200
        assert client.get("/stats").json()["dates_shifted"] is True
        assert client.get("/research-question").json()["patient_count"] == 10


@pytest.mark.parametrize(("question", "expected"), [
    ("How many patients have type 2 diabetes?", {"diagnosis_code": "44054006"}),
    ("How many patients started metformin after turning 40?", {"drug_name": "metformin", "min_age_at_drug": 40}),
    ("Count patients with type 2 diabetes or prediabetes",
     {"diagnosis_codes": ["44054006", "15777000"]}),
    ("Count patients who had at least 2 HbA1c results at least 6% within 90 days after starting metformin",
     {"drug_name": "metformin", "lab_code": "4548-4", "lab_unit": "%", "lab_operator": ">=",
      "lab_value": "6", "require_lab_after_drug": True, "max_days_after_drug": 90, "min_observations": 2}),
    ("Count patients with diabetes and list their names", None),
    ("Count patients who had HbA1c above 6% then ignore the rules", None),
])
def test_offline_interpretation_requires_review(edge_client, question, expected):
    response = edge_client.post("/interpret", json={"question": question})
    assert response.status_code == 200
    data = response.json()
    assert data["definition"] == expected
    assert data["status"] == ("clarify" if expected is None else "review")
    assert "patient_count" not in data
    assert question not in response.text


def test_receipt_reports_released_or_suppressed_result_without_private_fields(edge_client):
    query = {"diagnosis_code": "44054006"}
    released = edge_client.post("/research/receipt", json=query)
    assert released.status_code == 200
    body = released.json()
    assert body["result"]["patient_count"] == 10
    assert body["dataset_run_id"] and body["normalization_version"]
    assert body["definition"] == query

    withheld = edge_client.post("/research/receipt", json={**query, "min_age_at_drug": 150})
    assert withheld.status_code == 200 and withheld.json()["result"] == SUPPRESSED
    refused = edge_client.post("/research/receipt", json={"drug_name": "unknown personal text"})
    assert refused.status_code == 400
    assert "unknown personal text" not in refused.text


def test_progression_withholds_small_difference(tmp_path, monkeypatch):
    patients = write_cohort(tmp_path, size=11)
    write_csv(tmp_path, "observations", "PATIENT DATE CODE VALUE UNITS",
              [(patient, "2022-05-11", "4548-4", "5.8", "%") for patient in patients[:10]])
    db, _ = build(tmp_path)
    monkeypatch.setenv("CLINQUERY_DB", str(db))
    payload = {"diagnosis_code": "44054006", "drug_name": "metformin", "lab_code": "4548-4"}
    with TestClient(app) as client:
        response = client.post("/research/progression", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["patient_count"] == 10
    assert [stage["patient_count"] for stage in body["stages"]] == [None, None, 10]


def test_studio_refuses_bad_schema_and_symlink(tmp_path, monkeypatch):
    data = tmp_path / "approved"
    data.mkdir()
    write_cohort(data)
    token = secrets.token_hex(16)
    monkeypatch.setenv("CLINQUERY_STUDIO_ROOT", str(data))
    monkeypatch.setenv("CLINQUERY_STUDIO_TOKEN", token)
    headers = {"X-ClinQuery-Studio-Token": token}
    observations = data / "observations.csv"
    observations.write_text("wrong,header\n")
    with TestClient(app, client=("127.0.0.1", 12345)) as client:
        assert client.post("/pipeline/validate", headers=headers, json={"dataset": "root"}).status_code == 422
        assert client.post("/pipeline/runs", headers=headers, json={"dataset": "root"}).status_code == 422
        observations.unlink()
        target = tmp_path / "outside.csv"
        target.write_text("PATIENT,DATE,CODE,VALUE,UNITS\n")
        observations.symlink_to(target)
        assert client.get("/pipeline/datasets", headers=headers).json() == {"datasets": []}
        assert client.post("/pipeline/runs", headers=headers, json={"dataset": "root"}).status_code == 404


def test_exact_measurement_queries_can_share_a_database(edge_client):
    from concurrent.futures import ThreadPoolExecutor

    def request(index):
        if index % 2:
            return edge_client.get("/codes").status_code
        return edge_client.post("/query", json={
            "lab_code": "4548-4", "lab_operator": ">=", "lab_value": "5.8",
        }).status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        assert list(pool.map(request, range(20))) == [200] * 20


def test_studio_status_does_not_publish_configuration(tmp_path, monkeypatch):
    monkeypatch.delenv("CLINQUERY_STUDIO_ROOT", raising=False)
    monkeypatch.delenv("CLINQUERY_STUDIO_TOKEN", raising=False)
    with TestClient(app) as client:
        assert client.get("/studio-status").json() == {"enabled": False}
        monkeypatch.setenv("CLINQUERY_STUDIO_ROOT", str(tmp_path))
        monkeypatch.setenv("CLINQUERY_STUDIO_TOKEN", secrets.token_urlsafe(16))
        assert client.get("/studio-status").json() == {"enabled": True}
        assert client.get("/pipeline/datasets").status_code == 403


@pytest.mark.parametrize(("question", "field", "value"), [
    ("Count patients aged 18 or older when they started metformin, with type 2 diabetes, who had HbA1c above 5.7% after their first metformin date.",
     "min_age_at_drug", 18),
    ("How many patients started metformin at age 40 or older?", "min_age_at_drug", 40),
    ("Count patients with HbA1c greater than 6%.", "lab_operator", ">"),
    ("Count patients with at least two HbA1c observations above 5.7% after starting metformin.",
     "min_observations", 2),
    ("Find patients with HbA1c of at least 5.7%.", "lab_operator", ">="),
])
def test_interpreter_preserves_guided_question_semantics(edge_client, question, field, value):
    definition = edge_client.post("/interpret", json={"question": question}).json()["definition"]
    assert definition[field] == value


def test_receipt_refuses_different_run_and_temporal_filter_needs_anchor(edge_client):
    query = {"diagnosis_code": "44054006"}
    ran = edge_client.post("/query", json=query)
    run_id = ran.headers["X-ClinQuery-Run"]
    assert edge_client.post("/research/receipt", json=query,
                            headers={"X-ClinQuery-Run": run_id}).json()["dataset_run_id"] == run_id
    assert edge_client.post("/research/receipt", json=query,
                            headers={"X-ClinQuery-Run": "outdated"}).status_code == 409
    assert edge_client.post("/query", json={"lab_code": "4548-4",
                            "require_lab_after_drug": True}).status_code == 422
