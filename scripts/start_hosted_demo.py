"""Serve the public demo from fictional records generated on each start."""
import os
import tempfile
from pathlib import Path

import uvicorn


def main():
    # Set before importing the app so it configures hosted middleware and CORS.
    os.environ["CLINQUERY_ENV"] = "hosted"
    from scripts.demo_bad_inputs import build

    with tempfile.TemporaryDirectory(prefix="clinquery-public-") as folder:
        os.environ.update(build(Path(folder)))
        uvicorn.run(
            "src.api:app",
            host="0.0.0.0",
            port=int(os.environ["PORT"]),
            workers=1,
            access_log=False,
            proxy_headers=False,
        )


if __name__ == "__main__":
    main()
