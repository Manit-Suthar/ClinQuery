"""Opt-in local pipeline jobs sharing the main CLI implementation."""
import atexit
import csv
import asyncio
import json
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
from starlette.concurrency import run_in_threadpool

from .pipeline import FIELDS, required_columns, run, validate_header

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


def hosted():
    return bool(os.getenv("RENDER")) or os.getenv("CLINQUERY_ENV", "local") != "local"


def configured():
    return not hosted() and bool(os.environ.get("CLINQUERY_STUDIO_ROOT") and os.environ.get("CLINQUERY_STUDIO_TOKEN"))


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
    return validate_folder(resolved_dataset(body.dataset))


def validate_folder(folder):
    try:
        for table in FIELDS:
            with (folder / (table + ".csv")).open(encoding="utf-8-sig", newline="") as source:
                header = next(csv.reader(source, strict=True), [])
                missing = required_columns(table).difference(header)
                if missing:
                    raise HTTPException(422, f"{table}.csv needs " + ", ".join(sorted(missing)))
                validate_header(table, header)
    except (OSError, ValueError, csv.Error):
        raise HTTPException(422, "The four files must contain their required CSV headers.") from None
    return {"status": "validated", "tables": list(FIELDS)}


def active_pair():
    with _lock:
        return _active


def work(job, folder, shift, upload):
    def progress(stage, rows):
        with _lock:
            job.update(stage=stage, rows=rows)

    try:
        db, report = job["paths"]
        # Keep input fingerprints private and compare only identical file sets.
        digests = []
        for table in FIELDS:
            with (folder / f"{table}.csv").open("rb") as stream:
                digests.append(hashlib.file_digest(stream, "sha256").digest())
        stats = run(folder, db, report, shift, progress=progress)
        with duckdb.connect(str(db), read_only=True) as con:
            row = con.execute("SELECT run_id, dates_shifted FROM build_metadata").fetchone()
        if not stats["tables"]["patients"]["accepted_rows"] or row != (stats["run_id"], shift):
            raise ValueError("Artifact validation failed")
    except Exception:
        with _lock:
            job.update(state="failed", finished=time.monotonic(), error="Pipeline failed. Check required columns and CSV syntax.")
        return
    finally:
        if upload:
            upload.cleanup()
    with _lock:
        count = stats["research_count"]
        job["_files"] = digests
        job["_count"] = count
        for other in reversed(_jobs.values()):
            if (other.get("_files") == digests and other.get("dates_shifted") is not None
                    and other["dates_shifted"] != shift and min(count, other["_count"]) >= 10
                    and (count == other["_count"] or abs(count - other["_count"]) >= 10)):
                job["comparison"] = {"original": other["_count"] if shift else count,
                                     "shifted": count if shift else other["_count"]}
                break
        job.update(state="ready", tables=stats["tables"], dates_shifted=shift, finished=time.monotonic(), normalization=stats["normalization_stats"],
                   rejections=stats["rejections"], run_id=stats["run_id"])


def snapshot(job):
    return {k: v for k, v in job.items() if not k.startswith("_") and k not in ("paths", "started", "finished")} | {
        "elapsed_seconds": round(job.get("finished", time.monotonic()) - job["started"], 1),
    }


@router.post("/runs", status_code=202)
def launch(body: RunRequest):
    validate(body)
    return start_job(resolved_dataset(body.dataset), body.shift_dates)


def start_job(folder, shift, upload=None):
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
        threading.Thread(target=work, args=(job, folder, shift, upload), daemon=True).start()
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


def limits():
    return {"file": int(os.getenv("CLINQUERY_FILE_MIB", "384")) * 2**20,
            "total": int(os.getenv("CLINQUERY_TOTAL_MIB", "512")) * 2**20}


@router.get("/options")
def options():
    root = Path(os.environ["CLINQUERY_STUDIO_ROOT"]).resolve()
    sample = Path("coherent-clinical-data-csv").resolve()
    available = datasets()["datasets"]
    return {"datasets": available, "sample": not Path("coherent-clinical-data-csv").is_symlink() and root == sample and "root" in available,
            "limits": limits(), "columns": {f"{t}.csv": sorted(required_columns(t)) for t in FIELDS}}


# A single Blob of four ordered CSVs avoids multipart buffering and unbounded
# form fields. Only server constants are ever used to construct file paths.
_upload_slot = threading.Lock()


async def receive_files(request, folder, sizes):
    chunks = request.stream()
    chunk = memoryview(b"")
    for table, size in zip(FIELDS, sizes, strict=True):
        with (folder / f"{table}.csv").open("xb") as stream:
            while size:
                if not chunk:
                    chunk = memoryview(await anext(chunks, b""))
                    if not chunk:
                        raise HTTPException(422, "Incomplete upload.")
                part, chunk = chunk[:size], chunk[size:]
                if b"\x00" in part.tobytes():
                    raise HTTPException(422, "Expected text CSV files.")
                stream.write(part)
                size -= len(part)
    if chunk or await anext(chunks, b""):
        raise HTTPException(422, "Unexpected upload data.")


@router.post("/upload", status_code=202)
async def upload(request: Request, shift_dates: bool = False):
    if request.headers.get("x-synthetic-only") != "confirmed":
        raise HTTPException(400, "Confirm synthetic data only.")
    try:
        manifest = json.loads(request.headers["x-csv-files"])
        if [name for name, size in manifest] != [f"{table}.csv" for table in FIELDS]:
            raise ValueError
        sizes = [size for name, size in manifest]
        if any(type(s) is not int or s <= 0 for s in sizes):
            raise ValueError
        if sum(sizes) != int(request.headers["content-length"]):
            raise ValueError
    except (KeyError, ValueError, TypeError, RecursionError):
        raise HTTPException(422, "Select exactly the four required CSV files.") from None
    cap = limits()
    if max(sizes) > cap["file"] or sum(sizes) > cap["total"]:
        raise HTTPException(413, "Upload exceeds the configured size limit.")
    if not _upload_slot.acquire(False):
        raise HTTPException(409, "Another upload is in progress.")
    private = None
    try:
        private = tempfile.TemporaryDirectory(prefix="clinquery-upload-")
        folder = Path(private.name)
        async with asyncio.timeout(180):
            await receive_files(request, folder, sizes)
        await run_in_threadpool(validate_folder, folder)
        job = start_job(folder, shift_dates, private)
        private = None  # Worker owns cleanup through success or failure.
        return job
    except (TimeoutError, OSError):
        raise HTTPException(400, "Upload interrupted. Check file sizes and retry.") from None
    finally:
        if private:
            private.cleanup()
        _upload_slot.release()
