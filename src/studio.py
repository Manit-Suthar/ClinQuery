"""Opt-in local pipeline jobs sharing the main CLI implementation."""
import atexit
import csv
import hashlib
import hmac
import shutil
import ipaddress
import os
import re
import secrets
import tempfile
import threading
import time
from pathlib import Path

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, ConfigDict

import duckdb

from .pipeline import FIELDS, run, validate_header

_lock = threading.RLock()
_jobs = {}
_active = None
_origins = re.compile(r"http://(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?")
def candidates(root):
    result = {"root": root}
    if root.is_dir():
        for child in sorted(root.iterdir()):
            if child.is_dir() and not child.is_symlink():
                identifier = hashlib.sha256(child.name.encode()).hexdigest()[:20]
                result[identifier] = child
    return result


def unavailable():
    return HTTPException(404, "Approved dataset unavailable.")


def configured():
    return bool(os.environ.get("CLINQUERY_STUDIO_ROOT") and os.environ.get("CLINQUERY_STUDIO_TOKEN"))


def authorize(request: Request, x_clinquery_studio_token: str = Header(default="")):
    expected = os.environ.get("CLINQUERY_STUDIO_TOKEN")
    if not configured():
        raise HTTPException(404, "Pipeline Studio is disabled.")
    try:
        local = request.client and ipaddress.ip_address(request.client.host).is_loopback
    except ValueError:
        local = False
    origin = request.headers.get("origin")
    if (not local or (origin and not _origins.fullmatch(origin)) or
            not hmac.compare_digest(expected.encode(), x_clinquery_studio_token.encode())):
        raise HTTPException(403, "Local Studio authorization required.")


router = APIRouter(prefix="/pipeline", dependencies=[Depends(authorize)])


def resolved_dataset(identifier):
    root = Path(os.environ["CLINQUERY_STUDIO_ROOT"]).resolve()
    candidate = candidates(root).get(identifier)
    if candidate is None or candidate.is_symlink() or not candidate.is_dir():
        raise unavailable()
    for table in FIELDS:
        path = candidate / (table + ".csv")
        if path.is_symlink() or not path.is_file():
            raise unavailable()
    return candidate


@router.get("/datasets")
def datasets():
    root = Path(os.environ["CLINQUERY_STUDIO_ROOT"]).resolve()
    approved = []
    for identifier in candidates(root):
        try:
            resolved_dataset(identifier)
        except HTTPException:
            continue
        approved.append(identifier)
    return {"datasets": approved}


class RunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    dataset: str
    shift_dates: bool = False


@router.post("/validate")
def validate(body: RunRequest):
    folder = resolved_dataset(body.dataset)
    try:
        for table in FIELDS:
            with (folder / (table + ".csv")).open(encoding="utf-8-sig", newline="") as source:
                validate_header(table, next(csv.reader(source, strict=True), []))
    except (OSError, ValueError, csv.Error):
        raise HTTPException(422, "The four files must contain their required CSV headers.") from None
    return {"status": "validated", "tables": list(FIELDS)}


def active_pair():
    with _lock:
        return _active


def work(job, folder, shift):
    def progress(stage, rows):
        with _lock:
            job.update(stage=stage, rows=rows)

    try:
        db, report = job["paths"]
        stats = run(folder, db, report, shift, progress=progress)
        with duckdb.connect(str(db), read_only=True) as con:
            row = con.execute("SELECT run_id, dates_shifted FROM build_metadata").fetchone()
        if row != (stats["run_id"], shift):
            raise ValueError("Artifact validation failed")
    except Exception:
        with _lock:
            job.update(state="failed", finished=time.monotonic(), error="Pipeline failed. Check required columns and CSV syntax.")
        return
    with _lock:
        job.update(state="ready", finished=time.monotonic(), normalization=stats["normalization_stats"],
                   rejections=stats["rejections"], run_id=stats["run_id"])


def snapshot(job):
    return {k: v for k, v in job.items() if k not in ("paths", "started", "finished")} | {
        "elapsed_seconds": round(job.get("finished", time.monotonic()) - job["started"], 1),
    }


@router.post("/runs", status_code=202)
def launch(body: RunRequest):
    validate(body)
    folder = resolved_dataset(body.dataset)
    with _lock:
        if any(job["state"] == "running" for job in _jobs.values()):
            raise HTTPException(409, "A pipeline job is already running.")
        if len(_jobs) >= 8:
            raise HTTPException(409, "Session job limit reached. Restart the local service.")
        identifier = secrets.token_hex(16)
        target = Path(tempfile.mkdtemp(prefix="clinquery-studio-"))
        atexit.register(shutil.rmtree, target, ignore_errors=True)
        job = dict(id=identifier, state="running", stage="validating", rows=0,
                   paths=(target / "clean.duckdb", target / "report.json"),
                   started=time.monotonic())
        _jobs[identifier] = job
        threading.Thread(target=work, args=(job, folder, body.shift_dates), daemon=True).start()
        return snapshot(job)


@router.get("/runs")
def runs():
    with _lock:
        return {"runs": [snapshot(job) for job in reversed(_jobs.values())]}


@router.get("/runs/{identifier}")
def status(identifier: str):
    with _lock:
        if identifier not in _jobs:
            raise HTTPException(404, "Pipeline job unavailable.")
        return snapshot(_jobs[identifier])


@router.post("/runs/{identifier}/activate")
def activate(identifier: str):
    global _active
    with _lock:
        if identifier not in _jobs or _jobs[identifier]["state"] != "ready":
            raise HTTPException(409, "Only a completed run can be activated.")
        _active = _jobs[identifier]["paths"]
        return {"run_id": _jobs[identifier]["run_id"]}
