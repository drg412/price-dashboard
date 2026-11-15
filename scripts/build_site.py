"""Write the generated files the dashboard reads: site/config.json and site/data.json.

Both are built from the private data repo, are gitignored, and exist only in
the deployed site (behind the login wall). Only the fields the browser needs
are copied across; anything else in the private config stays private.

Run through scripts/build.py, which fetches the private data first.
"""

import json
from datetime import datetime, timezone
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site"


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


def price_status() -> dict:
    """Summary shown in the header. No prices are tracked until Phase 2."""
    return {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "last_checked": None,
        "items_tracked": 0,
        "items_at_target": 0,
    }


def write_json(path: Path, content: dict) -> None:
    path.write_text(json.dumps(content, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {path.relative_to(SITE.parent).as_posix()}")


def build(data_dir: Path) -> None:
    private_config = json.loads((data_dir / "config.json").read_text(encoding="utf-8"))
    write_json(SITE / "config.json", site_config(private_config))
    write_json(SITE / "data.json", price_status())
