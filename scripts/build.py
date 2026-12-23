"""Build the site: fetch the private data, generate the files it feeds, then
build the page (Svelte, through Vite) into dist/, which Cloudflare serves.

Usage:
    python3 scripts/build.py

This is the Cloudflare build command. Cloudflare installs the npm packages
before running it; locally they are installed on first use. With a checkout
of the data repo in the folder next to this one it needs no token. Preview
the result with

    npx wrangler dev
"""

import shutil
import subprocess
from pathlib import Path

import build_site
import fetch_private_data

ROOT = Path(__file__).resolve().parent.parent


def build_page() -> None:
    # shutil.which finds npm.cmd on Windows as well as npm elsewhere.
    npm = shutil.which("npm")
    if npm is None:
        raise SystemExit("npm not found: install Node.js (version in .node-version)")
    if not (ROOT / "node_modules").is_dir():
        subprocess.run([npm, "ci"], cwd=ROOT, check=True)
    subprocess.run([npm, "run", "build"], cwd=ROOT, check=True)


def main() -> None:
    data_dir = fetch_private_data.fetch()
    build_site.build(data_dir)
    build_page()
    print("Site build: OK")


if __name__ == "__main__":
    main()
