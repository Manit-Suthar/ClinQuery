"""Serve the built UI and local Studio on a trusted single-user workstation."""
import argparse
import hmac
import os
import secrets
import tempfile
import threading
import time
import webbrowser
from pathlib import Path

import uvicorn
from fastapi import Header, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from src.api import app
from src.studio import hosted


def attach_ui(port, ticket):
    origin = f"http://127.0.0.1:{port}"
    expires = time.monotonic() + 90

    @app.post("/local-session")
    async def exchange(request: Request, x_launch_ticket: str = Header(default="")):
        nonlocal ticket
        if (hosted() or not ticket or time.monotonic() > expires
                or request.client.host != "127.0.0.1"
                or request.headers.get("origin") != origin
                or request.headers.get("host") != origin[7:]
                or not hmac.compare_digest(ticket.encode(), x_launch_ticket.encode())):
            raise HTTPException(403, "Launch link expired. Reopen the local app.")
        ticket = None
        return JSONResponse({"token": os.environ["CLINQUERY_STUDIO_TOKEN"]},
                            headers={"Cache-Control": "no-store"})

    app.mount("/", StaticFiles(directory="frontend/dist", html=True))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", type=Path)
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    if hosted() or not Path("frontend/dist/index.html").is_file():
        parser.error("Use local mode and build the frontend first.")
    output = Path("outputs")
    output.mkdir(exist_ok=True)
    sample = Path("coherent-clinical-data-csv")
    root = args.input_dir or (sample if sample.is_dir() else output / "approved")
    if not args.input_dir and not sample.is_dir():
        root.mkdir(exist_ok=True)
    if not root.is_dir() or root.is_symlink():
        parser.error("Provide an existing local directory.")
    token = secrets.token_urlsafe(32)
    fd, temporary = tempfile.mkstemp(prefix=".studio-token-", dir=output)
    with os.fdopen(fd, "w", encoding="utf-8") as stream:
        stream.write(token + "\n")
    Path(temporary).replace(output / ".studio-token")
    os.environ["CLINQUERY_STUDIO_ROOT"] = str(root.resolve())
    os.environ["CLINQUERY_STUDIO_TOKEN"] = token
    ticket = secrets.token_urlsafe(32)
    attach_ui(args.port, ticket)
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=args.port,
                                           access_log=False, proxy_headers=False))

    def open_browser():
        while not server.started:
            time.sleep(.1)
        webbrowser.open(f"http://127.0.0.1:{args.port}/#launch={ticket}")

    if not args.no_browser:
        threading.Thread(target=open_browser, daemon=True).start()
    server.run()


if __name__ == "__main__":
    main()
