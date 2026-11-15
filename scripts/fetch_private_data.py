"""Fetch the private data repo at build time and check it is readable.

Usage:
    python3 scripts/fetch_private_data.py

In the Cloudflare build, set the secret DATA_REPO_TOKEN to a fine-grained
GitHub token with read-only "Contents" access to the private data repo. The
script downloads that repo into private-data/ (gitignored, and outside site/,
so none of it is published) and confirms config.json can be read.

Without a token (local development) it looks for a checkout of the data repo
in a folder next to this one and checks that instead.

Nothing from the private repo is printed: only file and key names, never
values. The token is sent to api.github.com in a header and is never written
to disk, put on a command line, or echoed.
"""

import io
import json
import os
import shutil
import sys
import tarfile
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_REPO = "drg412/price-dashboard-data"
OUT_DIR = ROOT / "private-data"


def download(repo: str, ref: str, token: str) -> bytes:
    """Return the repo's contents at ref as a gzipped tarball."""
    request = urllib.request.Request(
        f"https://api.github.com/repos/{repo}/tarball/{ref}",
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "price-dashboard-build",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.read()
    except urllib.error.HTTPError as err:
        hints = {
            401: "the token was rejected (expired, revoked or mistyped)",
            403: "the token lacks read access to Contents, or is rate limited",
            404: "repo not found, or the token cannot see it",
        }
        sys.exit(f"GitHub returned {err.code}: {hints.get(err.code, err.reason)}")
    except urllib.error.URLError as err:
        sys.exit(f"Could not reach GitHub: {err.reason}")


def extract(archive: bytes, dest: Path) -> None:
    """Unpack a GitHub tarball into dest, dropping its single top-level folder."""
    if dest.exists():
        shutil.rmtree(dest)
    dest.mkdir(parents=True)
    with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as tar:
        members = []
        for member in tar.getmembers():
            parts = Path(member.name).parts[1:]
            if not parts or not (member.isfile() or member.isdir()):
                continue  # the top-level folder itself, links, devices
            member.name = "/".join(parts)
            members.append(member)
        tar.extractall(dest, members=members, filter="data")


def check(data_dir: Path) -> None:
    """Stop the build unless config.json is present and has what we expect."""
    config_path = data_dir / "config.json"
    if not config_path.is_file():
        sys.exit("config.json is missing from the private data repo")
    try:
        config = json.loads(config_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as err:
        sys.exit(f"config.json is not valid JSON (line {err.lineno})")

    location = config.get("location") if isinstance(config, dict) else None
    if not isinstance(location, dict):
        sys.exit('config.json has no "location" section')
    for key in ("latitude", "longitude"):
        if not isinstance(location.get(key), (int, float)):
            sys.exit(f'config.json: location "{key}" is missing or not a number')

    print(f"config.json readable; sections: {', '.join(sorted(config))}")


def fetch() -> Path:
    """Make the private data available and return the folder that holds it."""
    token = os.environ.get("DATA_REPO_TOKEN", "").strip()
    repo = os.environ.get("DATA_REPO", DEFAULT_REPO)
    ref = os.environ.get("DATA_REPO_REF", "main")

    if token:
        print(f"Fetching private data repo ({ref}) from GitHub")
        extract(download(repo, ref, token), OUT_DIR)
        data_dir = OUT_DIR
    else:
        data_dir = ROOT.parent / repo.split("/")[-1]
        if not data_dir.is_dir():
            sys.exit(
                "DATA_REPO_TOKEN is not set and no local checkout was found at "
                f"{data_dir}"
            )
        print("DATA_REPO_TOKEN not set; using the local checkout next to this repo")

    check(data_dir)
    print("Private data repo: OK")
    return data_dir


if __name__ == "__main__":
    fetch()
