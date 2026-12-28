import json
import secrets
import time

import pytest
from fastapi.testclient import TestClient

from scripts.demo_bad_inputs import build
from src import studio
from src.api import app
from src.interpret import interpret
from src.ai_interpret import research_recommendations


@pytest.fixture
def local(tmp_path, monkeypatch):
    build(tmp_path)
    token = secrets.token_urlsafe()
    monkeypatch.setenv("CLINQUERY_STUDIO_ROOT", str(tmp_path))
    monkeypatch.setenv("CLINQUERY_STUDIO_TOKEN", token)
    monkeypatch.setattr(studio, "_jobs", {})
    monkeypatch.setattr(studio, "_active", None)
    files = [tmp_path / f"{table}.csv" for table in studio.FIELDS]
    manifest = [[p.name, p.stat().st_size] for p in files]
    headers = {"X-ClinQuery-Studio-Token": token, "X-Synthetic-Only": "confirmed",
               "X-CSV-Files": json.dumps(manifest)}
    with TestClient(app, client=("127.0.0.1", 9000), headers=headers) as client:
        yield client, b"".join(p.read_bytes() for p in files)


def test_private_upload(local, tmp_path, monkeypatch):
    client, data = local
    monkeypatch.setattr(studio.tempfile, "tempdir", str(tmp_path))
    path = "/pipeline/upload"
    for name in ("../patients.csv", "file.zip", "conditions.csv"):
        manifest = client.headers["x-csv-files"].replace("patients.csv", name)
        assert client.post(path, content=data, headers={"X-CSV-Files": manifest}).status_code == 422
    assert client.post(path, content=data[:-1]).status_code == 422
    assert client.post(path, content=data.replace(b"BIRTHDATE", b"xxxxxxxxx")).status_code == 422
    assert client.post(path, content=data, headers={"X-Synthetic-Only": ""}).status_code == 400
    response = client.post(path + "?shift_dates=true", content=data)
    assert response.status_code == 202
    run = "/pipeline/runs/" + response.json()["id"]
    for _ in range(100):
        if client.get(run).json()["state"] == "ready":
            break
        time.sleep(.02)
    assert client.post(run + "/activate").status_code == 200
    assert client.get("/stats").json()["dates_shifted"]
    assert client.get("/research-question").json()["patient_count"] == 10
    assert not list(tmp_path.glob("clinquery-upload-*"))


@pytest.mark.parametrize("limit", ["FILE", "TOTAL"])
def test_limits(local, monkeypatch, limit):
    client, data = local
    monkeypatch.setenv(f"CLINQUERY_{limit}_MIB", "0")
    assert client.post("/pipeline/upload", content=data).status_code == 413


def test_hosted_disables_administration_even_with_credentials(local, monkeypatch):
    client, data = local
    monkeypatch.setenv("CLINQUERY_ENV", "production")
    assert not client.get("/studio-status").json()["enabled"]
    assert client.post("/pipeline/upload", content=data).status_code == 404
    assert client.post("/pipeline/runs", json={"dataset": "root"}).status_code == 404
    assert client.post("/intelligence/analyze").status_code == 403


def test_browser_phrases_and_all_recommendations():
    assert interpret("How many patients were prescribed metformin?") == {"drug_name": "metformin"}
    assert interpret("How many patients started metformin after age 40?")["min_age_at_drug"] == 41
    for example in research_recommendations():
        assert interpret(example["question"]) == example["definition"]


def test_historical_active_ingredients():
    from src.normalization import ingredients
    assert ingredients("105078") == ["penicillin g"]
    assert ingredients("749882") == ["mestranol", "norethindrone"]
    assert ingredients("749762") == ["ethinyl estradiol", "levonorgestrel"]


def test_one_use_local_launch(monkeypatch):
    from fastapi import FastAPI
    from scripts import start_studio

    isolated = FastAPI()
    monkeypatch.setattr(start_studio, "app", isolated)
    monkeypatch.setattr(start_studio, "StaticFiles", lambda **kwargs: FastAPI())
    ticket = secrets.token_urlsafe()
    monkeypatch.setenv("CLINQUERY_STUDIO_TOKEN", secrets.token_urlsafe())
    start_studio.attach_ui(8080, ticket)
    origin = "http://127.0.0.1:8080"
    with TestClient(isolated, base_url=origin, client=("127.0.0.1", 9999)) as client:
        headers = {"X-Launch-Ticket": ticket, "Origin": origin}
        assert client.post("/local-session", headers=headers | {"Origin": "https://example.invalid"}).status_code == 403
        assert client.post("/local-session", headers=headers).status_code == 200
        assert client.post("/local-session", headers=headers).status_code == 403
