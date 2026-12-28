"""Exercise the production UI against an isolated, initially empty service."""
import os
import secrets
import subprocess
import tempfile
import threading
import time
from pathlib import Path

import uvicorn

from scripts.demo_bad_inputs import build
from scripts.start_studio import app, attach_ui
from src.studio import hosted


def main():
    sample = Path("coherent-clinical-data-csv")
    if hosted() or not sample.is_dir():
        raise SystemExit("Run locally with the supplied sample.")
    Path("outputs/refinement").mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        build(Path(tmp))
        os.environ.update(CLINQUERY_STUDIO_ROOT=str(sample.resolve()),
                          CLINQUERY_STUDIO_TOKEN=secrets.token_urlsafe(),
                          CLINQUERY_DB=str(Path(tmp) / "missing.db"),
                          CLINQUERY_REPORT=str(Path(tmp) / "missing.json"))
        ticket = secrets.token_urlsafe()
        attach_ui(8181, ticket)
        server = uvicorn.Server(uvicorn.Config(app, port=8181, access_log=False, proxy_headers=False))
        worker = threading.Thread(target=server.run)
        worker.start()
        try:
            while not server.started:
                if not worker.is_alive():
                    raise SystemExit("Acceptance server failed to start.")
                time.sleep(.1)
            subprocess.run(["node", "scripts/acceptance.mjs", tmp], text=True,
                           input=ticket, check=True, env={"PATH": os.environ["PATH"],
                           "HOME": os.environ["HOME"], "PLAYWRIGHT_MODULE": os.getenv("PLAYWRIGHT_MODULE", "")})
        finally:
            server.should_exit = True
            worker.join()


if __name__ == "__main__":
    main()
