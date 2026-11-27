"""Check every watchlist listing once and append the results to prices.csv.

Usage:
    python scripts/check_prices.py                 # data repo in the folder next to this one
    python scripts/check_prices.py --data-dir PATH
    python scripts/check_prices.py --dry-run       # fetch and print, write nothing

Reads watchlist/items.csv and watchlist/listings.csv from the private data
repo and appends one row per successful check to its data/prices.csv, which
is append-only. A listing that fails, or that does not match its item, is
reported and skipped; the other listings still run.
"""

import argparse
import csv
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from fetchers import PRICE_FIELDS, FetchError, camel_rss, shopify, structured

METHODS = {
    "camel_rss": camel_rss.fetch,
    "shopify_handle": shopify.fetch,
    "structured_data": structured.fetch,
}

SECONDS_BETWEEN_REQUESTS_TO_ONE_STORE = 2.0


def read_csv(path: Path) -> list[dict]:
    if not path.is_file():
        return []
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def append_prices(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    is_new = not path.is_file() or path.stat().st_size == 0
    with open(path, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=PRICE_FIELDS, lineterminator="\n")
        if is_new:
            writer.writeheader()
        writer.writerows(rows)


def check_header(path: Path) -> None:
    """Refuse to append rows whose columns would not line up with the file's."""
    if not path.is_file() or path.stat().st_size == 0:
        return
    with open(path, newline="", encoding="utf-8") as f:
        header = next(csv.reader(f), [])
    if tuple(header) != PRICE_FIELDS:
        sys.exit(f"{path} has columns {header}; expected {list(PRICE_FIELDS)}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument(
        "--data-dir", type=Path, default=ROOT.parent / "price-dashboard-data"
    )
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    items = {
        row["id"]: row for row in read_csv(args.data_dir / "watchlist" / "items.csv")
    }
    listings = read_csv(args.data_dir / "watchlist" / "listings.csv")
    stores = {row["id"]: row for row in read_csv(ROOT / "registry" / "stores.csv")}
    if not listings:
        sys.exit(f"No listings found in {args.data_dir / 'watchlist' / 'listings.csv'}")
    if not args.dry_run:
        check_header(args.data_dir / "data" / "prices.csv")

    observed_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    last_request: dict[str, float] = {}
    loaded_pages: set[tuple[str, str, str]] = set()
    rows, failures, skipped = [], 0, 0

    for listing in listings:
        part = (listing.get("part") or "").strip()
        version = (listing.get("version") or "").strip()
        label = f"{listing['item_id']} @ {listing['store_id']}"
        if version:
            label += f" ({version})"
        item = items.get(listing["item_id"])
        store = stores.get(listing["store_id"])
        fetch = METHODS.get(listing["method"])
        if item is None or store is None:
            print(f"FAIL  {label}: unknown {'item' if item is None else 'store'} id")
            failures += 1
            continue
        if fetch is None:
            print(f"SKIP  {label}: no fetcher yet for method {listing['method']!r}")
            skipped += 1
            continue

        host = urlsplit(store["url"]).netloc
        page = (listing["method"], store["url"], listing["locator"])
        wait = SECONDS_BETWEEN_REQUESTS_TO_ONE_STORE - (
            time.monotonic() - last_request.get(host, 0)
        )
        # A page already loaded this run comes from memory, so no pause.
        if page not in loaded_pages and host in last_request and wait > 0:
            time.sleep(wait)
        try:
            seen = fetch(store["url"], listing, item)
        except FetchError as err:
            print(f"FAIL  {label}: {err}")
            failures += 1
            continue
        finally:
            last_request[host] = time.monotonic()
        loaded_pages.add(page)

        rows.append(
            {
                "item_id": listing["item_id"],
                "store_id": listing["store_id"],
                "observed_at": observed_at,
                **seen,
                "part": part,
                "version": version,
            }
        )
        print(
            f"OK    {label}: {seen['price']} {seen['currency']} ({seen['stock_status']})"
        )

    if rows and not args.dry_run:
        append_prices(args.data_dir / "data" / "prices.csv", rows)
    print(
        f"\n{len(rows)} recorded, {failures} failed, {skipped} skipped"
        + (" (dry run: nothing written)" if args.dry_run else "")
    )
    if failures and not rows:
        sys.exit(1)


if __name__ == "__main__":
    main()
