"""Tests for privacy-safe clinical measurement anomaly analysis."""
import duckdb
import numpy as np
from fastapi.testclient import TestClient

from src.api import app
from src.intelligence import (
    CONFIG_VERSION,
    AnalysisConfig,
    analyze_database,
    analyze_values,
    clear_cache,
    get_cached_analysis,
    isolation_forest_scores,
    store_cached_analysis,
)


def _make_synthetic_db(path):
    con = duckdb.connect(str(path))
    con.execute("CREATE TABLE build_metadata (run_id VARCHAR, dates_shifted BOOLEAN)")
    con.execute("INSERT INTO build_metadata VALUES ('run-synth-1', false)")
    con.execute(
        "CREATE TABLE observations (patient VARCHAR, code VARCHAR, units VARCHAR, value VARCHAR)"
    )
    rng = np.random.default_rng(7)
    rows = []
    # Lab A: normal cluster + 15 injected high anomalies (unit '%', enough for non-suppressed cell)
    normal_a = rng.normal(5.4, 0.25, size=200)
    anomalies_a = np.linspace(11.0, 14.5, 15)
    for i, v in enumerate(np.concatenate([normal_a, anomalies_a])):
        rows.append((f"p{i % 40}", "4548-4", "%", f"{v:.2f}"))
    # Lab A incompatible unit: mmol/mol (kept strictly separate!)
    for i, v in enumerate(rng.normal(36.0, 3.0, size=50)):
        rows.append((f"p{i % 20}", "4548-4", "mmol/mol", f"{v:.2f}"))
    # Lab B: constant values (must be skipped_constant)
    for i in range(40):
        rows.append((f"p{i % 15}", "9999-1", "mg/dL", "5.0"))
    # Lab C: insufficient sample size (must be skipped_insufficient)
    for i in range(12):
        rows.append((f"p{i}", "9999-2", "mg/dL", f"{1.0 + i * 0.1:.2f}"))
    con.executemany("INSERT INTO observations VALUES (?, ?, ?, ?)", rows)
    con.close()
    return len(rows)


def test_synthetic_injected_anomalies_and_reproducibility():
    rng = np.random.default_rng(123)
    inliers = rng.normal(5.5, 0.2, size=300)
    injected = np.array([12.0, 12.5, 13.0, 13.5, 14.0, 14.5, 15.0, 15.5, 16.0, 16.5, 17.0, 17.5])
    data = np.concatenate([inliers, injected])

    s1 = isolation_forest_scores(data, AnalysisConfig(random_seed=42))
    s2 = isolation_forest_scores(data, AnalysisConfig(random_seed=42))
    assert np.array_equal(s1, s2), "Isolation Forest must be deterministic for fixed seed"

    # Injected extreme points should score clearly higher than typical inliers.
    assert s1[len(inliers):].mean() > s1[:len(inliers)].mean() + 0.20

    res = analyze_values(data, AnalysisConfig(random_seed=42))
    assert res["status"] == "analyzed"
    assert res["methods"]["isolation_forest"]["flagged"]["count"] >= 10
    assert res["methods"]["iqr"]["flagged"]["count"] >= 10
    assert res["methods"]["mad"]["flagged"]["count"] >= 10
    # Consensus + iforest_only are suppressed together if either complement is < 10.
    assert res["agreement"]["consensus"]["suppressed"] is True


def test_edge_cases_constant_insufficient_and_nonfinite():
    small = analyze_values(np.arange(15, dtype=float))
    assert small["status"] == "skipped_insufficient_sample"

    const = analyze_values(np.full(50, 7.2))
    assert const["status"] == "skipped_constant"

    dirty = np.concatenate([np.linspace(1.0, 2.0, 40), [np.nan, np.inf, -np.inf]])
    res = analyze_values(dirty)
    assert res["status"] == "analyzed"
    assert res["nonfinite_removed"] == 3
    assert res["numeric_count"] == 40


def test_privacy_suppression_for_small_anomaly_cells():
    rng = np.random.default_rng(9)
    # Only 3 extreme anomalies -> cell must be suppressed (< 10)
    data = np.concatenate([rng.normal(10.0, 0.2, size=100), [30.0, 31.0, 32.0]])
    res = analyze_values(data)
    assert res["status"] == "analyzed"
    # Secondary suppression ensures >= 2 bins are suppressed whenever any bin is suppressed.
    suppressed_bins = [b for b in res["histogram"] if b["suppressed"]]
    assert len(suppressed_bins) >= 2, "Secondary suppression must prevent single-bin reconstruction"
    for b in suppressed_bins:
        assert b["count"] is None


def test_distinct_patient_threshold_suppresses_many_obs_from_few_patients():
    rng = np.random.default_rng(17)
    inliers = rng.normal(5.4, 0.2, size=200)
    inlier_pids = np.array([f"p{i % 40}" for i in range(200)])
    # 25 extreme anomalies (>= 10 obs!), but all from ONLY 3 distinct patients (< 10 patients!)
    anomalies = np.linspace(14.0, 18.0, 25)
    anom_pids = np.array([f"rare_{i % 3}" for i in range(25)])

    data = np.concatenate([inliers, anomalies])
    pids = np.concatenate([inlier_pids, anom_pids])

    res = analyze_values(data, patient_ids=pids)
    assert res["status"] == "analyzed"
    # All anomaly subgroups that only capture those 3 patients must be suppressed!
    assert res["methods"]["iqr"]["flagged"]["suppressed"] is True
    assert res["methods"]["mad"]["flagged"]["suppressed"] is True
    assert res["agreement"]["consensus"]["suppressed"] is True
    # Any histogram bin containing those 3 patients must be suppressed
    for b in res["histogram"]:
        if b["low"] >= 13.0 and b["count"] != 0:
            assert b["suppressed"] is True
            assert b["count"] is None


def test_database_keeps_units_separate_and_never_modifies_records(tmp_path):
    db_path = tmp_path / "synth.duckdb"
    initial_rows = _make_synthetic_db(db_path)

    with duckdb.connect(str(db_path), read_only=True) as con:
        report = analyze_database(con)
        after_rows = con.execute("SELECT count(*) FROM observations").fetchone()[0]

    assert after_rows == initial_rows
    assert report["records_modified"] == 0
    assert report["advisory_only"] is True
    assert report["overview"]["groups_skipped_constant"] == 1
    assert report["overview"]["groups_skipped_insufficient"] == 1

    keys = {(g["code"], g["unit"]) for g in report["groups"]}
    assert ("4548-4", "%") in keys
    assert ("4548-4", "mmol/mol") in keys
    # Ensure no patient identifiers or individual score arrays are ever exposed.
    dumped = str(report)
    assert "p0" not in dumped
    assert "scores" not in dumped


def test_cache_invalidation_on_run_change():
    clear_cache()
    fake = {"dataset_run_id": "run-A", "config_version": CONFIG_VERSION}
    store_cached_analysis(fake)
    assert get_cached_analysis("run-A") == fake
    assert get_cached_analysis("run-B") is None
    clear_cache()


def test_intelligence_api_endpoints(tmp_path, monkeypatch):
    clear_cache()
    db_path = tmp_path / "api_synth.duckdb"
    _make_synthetic_db(db_path)
    monkeypatch.setenv("CLINQUERY_DB", str(db_path))

    client = TestClient(app)
    r1 = client.get("/intelligence/summary")
    assert r1.status_code == 200
    assert r1.json()["status"] == "not_run"

    r2 = client.post("/intelligence/analyze")
    assert r2.status_code == 200
    body = r2.json()
    assert body["status"] == "ready"
    assert body["dataset_run_id"] == "run-synth-1"
    assert body["records_modified"] == 0

    r3 = client.get("/intelligence/summary")
    assert r3.status_code == 200
    assert r3.json()["status"] == "ready"
    assert r3.json()["analysis_run_id"] == body["analysis_run_id"]
    clear_cache()
