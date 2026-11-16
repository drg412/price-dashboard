"""Write the generated files the dashboard reads: site/config.json and site/data.json.

Both are built from the private data repo, are gitignored, and exist only in
the deployed site (behind the login wall). Only the fields the browser needs
are copied across; anything else in the private config stays private.

data.json holds, per watchlist item, the latest offer from each store, the
best of those by landed cost (price + shipping where known), the lowest
landed cost ever recorded, and whether the item is at or below its target.

Run through scripts/build.py, which fetches the private data first.
"""

import csv
import json
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"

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
    }


def watchlist(data_dir: Path) -> dict:
    items = read_csv(data_dir / "watchlist" / "items.csv")
    prices = read_csv(data_dir / "data" / "prices.csv")
    store_names = {
        s["id"]: s["name"] for s in read_csv(ROOT / "registry" / "stores.csv")
    }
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
        seen = sorted(history.get(item["id"], []), key=lambda o: o["observed_at"])
        # ISO timestamps sort as text, so the last one per store is the latest.
        latest = {o["store_id"]: o for o in seen}
        offers = sorted(
            latest.values(),
            key=lambda o: (o["stock_status"] not in BUYABLE, o["landed"]),
        )
        best = offers[0] if offers else None
        lowest = min(seen, key=lambda o: o["landed"], default=None)
        target = money(item.get("target_price"))
        check_times = {o["observed_at"] for o in seen}

        out.append(
            {
                "id": item["id"],
                "name": item["name"],
                "brand": brand_names.get(item.get("brand_id", ""), ""),
                "mpn": item.get("mpn", ""),
                "target_price": None if target is None else float(target),
                "offers": offers,
                "lowest_seen": lowest
                and {
                    "landed": lowest["landed"],
                    "store": lowest["store"],
                    "observed_at": lowest["observed_at"],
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
                    and len(check_times) > 1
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
