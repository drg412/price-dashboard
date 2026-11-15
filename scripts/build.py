"""Build the site: fetch the private data, then generate the files it feeds.

Usage:
    python3 scripts/build.py

This is the Cloudflare build command. Locally, with a checkout of the data
repo in the folder next to this one, it needs no token; preview the result with

    python -m http.server --directory site
"""

import build_site
import fetch_private_data


def main() -> None:
    data_dir = fetch_private_data.fetch()
    build_site.build(data_dir)
    print("Site build: OK")


if __name__ == "__main__":
    main()
