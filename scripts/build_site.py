"""Write the generated files the dashboard reads: config.json and data.json.

Both go in site/public/, which the page build copies into dist/ unchanged.
Both are built from the private data repo, are gitignored, and exist only in
the deployed site (behind the login wall). Only the fields the browser needs
are copied across; anything else in the private config stays private.

data.json holds, per watchlist item: every version's latest offer at each
store, the best of those by landed cost (price + shipping where known), the
lowest and highest buyable landed cost recorded, the price history compressed
into periods of unchanged price and stock, and whether the item is at or below
its target.

Price changes and the trend chart follow one exact version at one store, so
adding a cheaper color to an item never looks like a price drop.

Run through scripts/build.py, which fetches the private data first.
"""

import csv
import json
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site" / "public"

# A store that cannot sell the item right now should not win "best price".
BUYABLE = ("in_stock", "preorder")


def read_csv(path: Path) -> list[dict]:
    if not path.is_file():
        return []
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def money(text: str | None) -> Decimal | None:
    try:
        value = Decimal((text or "").strip())
    except InvalidOperation:
        return None
    return value if value.is_finite() and value >= 0 else None


def site_config(private_config: dict) -> dict:
    """Pick out the settings the browser needs."""
    source = private_config["location"]
    location = {
        "latitude": float(source["latitude"]),
        "longitude": float(source["longitude"]),
    }
    for key in ("name", "timezone"):
        if isinstance(source.get(key), str) and source[key].strip():
            location[key] = source[key].strip()
    return {"location": location}


def offer(row: dict, store_names: dict) -> dict | None:
    """One price observation as the dashboard shows it, or None if unusable."""
    price = money(row.get("price"))
    if price is None:
        return None
    shipping = money(row.get("shipping"))
    url = (row.get("source_url") or "").strip()
    return {
        "store_id": row["store_id"],
        "store": store_names.get(row["store_id"], row["store_id"]),
        "price": float(price),
        "shipping": None if shipping is None else float(shipping),
        "landed": float(price + (shipping or 0)),
        "currency": (row.get("currency") or "USD").strip().upper(),
        "stock_status": row.get("stock_status") or "unknown",
        "url": url if url.startswith("https://") else None,
        "observed_at": row["observed_at"],
        "part": (row.get("part") or "").strip(),
        "version": (row.get("version") or "").strip(),
    }


def offer_rank(seen: dict) -> tuple:
    """Buyable before not buyable, then cheapest, then a stable order."""
    return (
        seen["stock_status"] not in BUYABLE,
        seen["landed"],
        seen["store"],
        seen["version"],
    )


def same_version(seen: dict) -> tuple[str, str]:
    return (seen["store_id"], seen["part"])


def current_offers(seen: list[dict]) -> list[dict]:
    """Every version recorded in each store's most recent check, best first."""
    latest: dict[str, str] = {}
    for row in seen:
        latest[row["store_id"]] = max(
            latest.get(row["store_id"], ""), row["observed_at"]
        )
    return sorted(
        (row for row in seen if row["observed_at"] == latest[row["store_id"]]),
        key=offer_rank,
    )


def price_runs(seen: list[dict]) -> list[dict]:
    """Merge a version's checks into periods of unchanged price and stock.

    `seen` must be oldest first. The result is too. This keeps data.json small
    however often prices are checked, without losing any change.
    """
    open_runs: dict[tuple[str, str], dict] = {}
    runs = []
    for row in seen:
        run = open_runs.get(same_version(row))
        if run and all(
            run[key] == row[key]
            for key in ("price", "shipping", "currency", "stock_status")
        ):
            run["to"] = row["observed_at"]
            run["checks"] += 1
            continue
        run = {
            key: row[key]
            for key in (
                "store",
                "version",
                "part",
                "price",
                "shipping",
                "landed",
                "currency",
                "stock_status",
                "url",
            )
        }
        run.update({"from": row["observed_at"], "to": row["observed_at"], "checks": 1})
        open_runs[same_version(row)] = run
        runs.append(run)
    return runs


def price_change(own: list[dict], best: dict) -> dict | None:
    """How the best version's price moved. `own` is its checks, oldest first."""
    if len(own) < 2:
        return None
    since = own[-1]["observed_at"]
    for row in reversed(own):
        if row["landed"] != best["landed"]:
            return {
                "amount": round(best["landed"] - row["landed"], 2),
                "previous": row["landed"],
                "since": since,
            }
        since = row["observed_at"]
    return {"amount": 0, "previous": best["landed"], "since": since}


def trend_points(own: list[dict]) -> list[dict]:
    """Where a step chart of this version's price needs a point."""
    if len({row["observed_at"] for row in own}) < 2:
        return []
    points = [
        {"at": run["from"], "landed": run["landed"], "stock": run["stock_status"]}
        for run in price_runs(own)
    ]
    if points[-1]["at"] != own[-1]["observed_at"]:
        points.append(
            {
                "at": own[-1]["observed_at"],
                "landed": own[-1]["landed"],
                "stock": own[-1]["stock_status"],
            }
        )
    return points


def seen_summary(row: dict | None) -> dict | None:
    return row and {
        "landed": row["landed"],
        "store": row["store"],
        "version": row["version"],
        "observed_at": row["observed_at"],
    }


def watchlist(data_dir: Path) -> dict:
    items = read_csv(data_dir / "watchlist" / "items.csv")
    prices = read_csv(data_dir / "data" / "prices.csv")
    stores = {s["id"]: s for s in read_csv(ROOT / "registry" / "stores.csv")}
    store_names = {store_id: store["name"] for store_id, store in stores.items()}
    brand_names = {
        b["id"]: b["name"] for b in read_csv(ROOT / "registry" / "brands.csv")
    }

    history: dict[str, list[dict]] = {}
    for row in prices:
        seen = offer(row, store_names)
        if seen:
            history.setdefault(row["item_id"], []).append(seen)

    out = []
    for item in items:
        # ISO timestamps sort as text, so this is oldest first.
        seen = sorted(history.get(item["id"], []), key=lambda o: o["observed_at"])
        options = current_offers(seen)
        by_store: dict[str, dict] = {}
        for option in options:
            by_store.setdefault(option["store_id"], option)
        offers = list(by_store.values())
        best = options[0] if options else None
        buyable = [o for o in seen if o["stock_status"] in BUYABLE]
        lowest = min(buyable, key=lambda o: o["landed"], default=None)
        highest = max(buyable, key=lambda o: o["landed"], default=None)
        target = money(item.get("target_price"))
        check_times = {o["observed_at"] for o in seen}
        own = [o for o in seen if best and same_version(o) == same_version(best)]
        best_versions = list(
            dict.fromkeys(
                o["version"]
                for o in options
                if best
                and o["version"]
                and o["stock_status"] in BUYABLE
                and o["landed"] == best["landed"]
            )
        )

        out.append(
            {
                "id": item["id"],
                "name": item["name"],
                "brand": brand_names.get(item.get("brand_id", ""), ""),
                "mpn": item.get("mpn", ""),
                "notes": item.get("notes", ""),
                "target_price": None if target is None else float(target),
                "offers": offers,
                "options": options,
                "best_versions": best_versions,
                "stores": [
                    {
                        "name": offer_row["store"],
                        "ships_from": stores.get(offer_row["store_id"], {}).get(
                            "ships_from", ""
                        ),
                    }
                    for offer_row in offers
                ],
                "lowest_seen": seen_summary(lowest),
                "highest_seen": seen_summary(highest),
                "change": price_change(own, best) if best else None,
                "first_seen": seen[0]["observed_at"] if seen else None,
                "check_count": len(check_times),
                "history": list(reversed(price_runs(seen))),
                "trend": {
                    "store": best["store"] if best else "",
                    "version": best["version"] if best else "",
                    "points": trend_points(own),
                },
                "at_target": bool(
                    best
                    and target is not None
                    and best["stock_status"] in BUYABLE
                    and Decimal(str(best["landed"])) <= target
                ),
                # Only meaningful once there is some history to be lowest in.
                "is_lowest": bool(
                    best
                    and lowest
                    and len({o["observed_at"] for o in own}) > 1
                    and best["stock_status"] in BUYABLE
                    and best["landed"] <= lowest["landed"]
                ),
            }
        )

    checked = [o["observed_at"] for seen in history.values() for o in seen]
    return {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "last_checked": max(checked, default=None),
        "items_tracked": len(out),
        "items_at_target": sum(1 for item in out if item["at_target"]),
        "items": out,
    }


def write_json(path: Path, content: dict) -> None:
    path.write_text(json.dumps(content, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {path.relative_to(ROOT).as_posix()}")


def build(data_dir: Path) -> None:
    private_config = json.loads((data_dir / "config.json").read_text(encoding="utf-8"))
    write_json(SITE / "config.json", site_config(private_config))
    write_json(SITE / "data.json", watchlist(data_dir))
