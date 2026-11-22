"""Tests for how price rows become dashboard data. No network access.

Run with:  python -m unittest discover tests
"""

import csv
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from build_site import watchlist

from fetchers import PRICE_FIELDS, FetchError, listing_part

T1, T2, T3 = "2026-11-20T10:00:00Z", "2026-11-21T10:00:00Z", "2026-11-22T10:00:00Z"


def price(when, amount, part="", version="", store="shop", stock="in_stock"):
    return {
        "item_id": "light",
        "store_id": store,
        "observed_at": when,
        "price": amount,
        "shipping": "",
        "currency": "USD",
        "stock_status": stock,
        "source_url": "https://example.com/light",
        "part": part,
        "version": version,
    }


def build(rows) -> dict:
    with tempfile.TemporaryDirectory() as folder:
        data = Path(folder)
        (data / "watchlist").mkdir()
        (data / "data").mkdir()
        with open(data / "watchlist" / "items.csv", "w", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["id", "name", "brand_id", "mpn", "target_price", "notes"])
            writer.writerow(["light", "Light", "", "", "", "Any color"])
        with open(data / "data" / "prices.csv", "w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=PRICE_FIELDS)
            writer.writeheader()
            writer.writerows(rows)
        return watchlist(data)["items"][0]


class Versions(unittest.TestCase):
    def test_cheapest_color_is_the_best_offer(self):
        item = build(
            [
                price(T1, "107.99", "MAO1", "MAO"),
                price(T1, "99.99", "SLV1", "Silver"),
            ]
        )
        self.assertEqual(item["offers"][0]["version"], "Silver")
        self.assertEqual(len(item["offers"]), 1)
        self.assertEqual(len(item["options"]), 2)

    def test_out_of_stock_color_cannot_win(self):
        item = build(
            [
                price(T1, "107.99", "MAO1", "MAO"),
                price(T1, "99.99", "SLV1", "Silver", stock="out_of_stock"),
            ]
        )
        self.assertEqual(item["offers"][0]["version"], "MAO")
        self.assertEqual(item["lowest_seen"]["landed"], 107.99)

    def test_colors_tied_on_price_are_all_named(self):
        item = build(
            [
                price(T1, "35.99", "BLK1", "Black"),
                price(T1, "35.99", "RED1", "Red"),
            ]
        )
        self.assertEqual(item["best_versions"], ["Black", "Red"])

    def test_adding_a_cheaper_color_is_not_a_price_drop(self):
        item = build(
            [
                price(T1, "107.99"),
                price(T2, "107.99", "MAO1", "MAO"),
                price(T2, "99.99", "SLV1", "Silver"),
            ]
        )
        self.assertEqual(item["offers"][0]["version"], "Silver")
        self.assertIsNone(item["change"])
        self.assertFalse(item["is_lowest"])
        self.assertEqual(item["trend"]["points"], [])

    def test_rows_from_before_versions_are_not_current(self):
        item = build([price(T1, "90.00"), price(T2, "107.99", "MAO1", "MAO")])
        self.assertEqual([o["version"] for o in item["options"]], ["MAO"])


class History(unittest.TestCase):
    def test_unchanged_checks_merge_into_one_period(self):
        item = build([price(T1, "50.00"), price(T2, "50.00"), price(T3, "45.00")])
        newest, oldest = item["history"]
        self.assertEqual((oldest["from"], oldest["to"], oldest["checks"]), (T1, T2, 2))
        self.assertEqual((newest["from"], newest["landed"]), (T3, 45.0))

    def test_stock_change_starts_a_new_period(self):
        item = build(
            [price(T1, "50.00"), price(T2, "50.00", stock="out_of_stock")],
        )
        self.assertEqual(len(item["history"]), 2)

    def test_price_change_reports_amount_and_date(self):
        item = build([price(T1, "50.00"), price(T2, "45.00"), price(T3, "45.00")])
        self.assertEqual(
            item["change"], {"amount": -5.0, "previous": 50.0, "since": T2}
        )

    def test_steady_price_reports_no_change(self):
        item = build([price(T1, "50.00"), price(T2, "50.00")])
        self.assertEqual(item["change"]["amount"], 0)
        self.assertEqual(item["change"]["since"], T1)

    def test_trend_ends_at_the_latest_check(self):
        item = build([price(T1, "50.00"), price(T2, "45.00"), price(T3, "45.00")])
        self.assertEqual(
            [(p["at"], p["landed"]) for p in item["trend"]["points"]],
            [(T1, 50.0), (T2, 45.0), (T3, 45.0)],
        )


class ListingPart(unittest.TestCase):
    def test_listing_part_overrides_the_item(self):
        self.assertEqual(listing_part({"part": "A1"}, {"mpn": "B2"}), "A1")

    def test_falls_back_to_the_item(self):
        self.assertEqual(listing_part({"part": ""}, {"mpn": "B2"}), "B2")

    def test_version_without_a_part_is_refused(self):
        with self.assertRaises(FetchError):
            listing_part({"version": "Black"}, {"mpn": ""})


if __name__ == "__main__":
    unittest.main()
