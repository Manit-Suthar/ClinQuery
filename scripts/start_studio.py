"""Start the loopback API with Studio enabled and a private local token."""
import argparse
import os
import secrets
import tempfile
from pathlib import Path

import uvicorn


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", required=True, type=Path)
    args = parser.parse_args()
    root = args.input_dir.resolve()
    if not root.is_dir():
        parser.error("Provide an existing local directory.")
    output = Path("outputs")
    output.mkdir(exist_ok=True)
    target = output / ".studio-token"
    token = secrets.token_urlsafe(32)
    fd, temporary = tempfile.mkstemp(prefix=".studio-token-", dir=output)
    with os.fdopen(fd, "w", encoding="utf-8") as stream:
        stream.write(token + "\n")
    Path(temporary).replace(target)
    os.environ["CLINQUERY_STUDIO_ROOT"] = str(root)
    os.environ["CLINQUERY_STUDIO_TOKEN"] = token
    print("Studio enabled. Paste the token from outputs/.studio-token into the Studio tab.", flush=True)
    uvicorn.run("src.api:app", host="127.0.0.1", port=8000, access_log=False, proxy_headers=False)


if __name__ == "__main__":
    main()
