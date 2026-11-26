"""Tests for the Shopify fetcher's matching rules. No network access.

Run with:  python -m unittest discover tests
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fetchers import FetchError, normalize_part
from fetchers.shopify import observe


def variant(title, sku, price, available=True, compare_at=None, vid=1):
    return {
        "id": vid,
        "title": title,
        "options": title.split(" / "),
        "sku": sku,
        "price": price,
        "compare_at_price": compare_at,
        "available": available,
    }


SINGLE = {"variants": [variant("Default Title", "3725Z", 9443)]}

CONFIGS = {
    "variants": [
        variant(
            f"16G DDR4 + 500GB SSD + Dual LAN 2.5G (Pre-order) / Navy Blue / {plug}",
            "BL/EQ14",
            38900,
            compare_at=47900,
            vid=i,
        )
        for i, plug in enumerate(["US", "EU", "UK", "AU", "JP"], start=10)
    ]
}


class NormalizePart(unittest.TestCase):
    def test_strips_spaces_and_punctuation(self):
        self.assertEqual(normalize_part("87 01 250"), "8701250")
        self.assertEqual(normalize_part("rh3vhs"), "RH3VHS")
        self.assertEqual(normalize_part("4000-6"), "40006")


class Observe(unittest.TestCase):
    def test_single_variant_with_matching_part_number(self):
        seen = observe(SINGLE, mpn="3725Z")
        self.assertEqual(seen["price"], "94.43")
        self.assertEqual(seen["stock_status"], "in_stock")

    def test_part_number_is_compared_without_spaces(self):
        product = {"variants": [variant("Default Title", "8701250", 3317)]}
        self.assertEqual(observe(product, mpn="87 01 250")["price"], "33.17")

    def test_wrong_part_number_is_refused(self):
        with self.assertRaises(FetchError):
            observe(SINGLE, mpn="3726Z")

    def test_variant_terms_pick_exactly_one(self):
        seen = observe(CONFIGS, variant_terms=["16G", "500GB", "Dual LAN 2.5G", "US"])
        self.assertEqual(seen["variant_id"], 10)

    def test_short_term_must_match_a_whole_option(self):
        # "US" must not match "AU" or any other option by accident.
        seen = observe(CONFIGS, variant_terms=["AU"])
        self.assertEqual(seen["variant_id"], 13)

    def test_short_term_matches_the_first_word_of_an_option(self):
        # Seen 2026-11-25: the store moved "(Pre-order)" onto the plug option.
        product = {
            "variants": [
                variant(f"16G + 500GB / Navy Blue / {plug}", "BL/EQ14", 38900, vid=i)
                for i, plug in enumerate(
                    ["USB Hub", "US (Pre-order)", "AU (Pre-order)"], start=20
                )
            ]
        }
        seen = observe(product, variant_terms=["16G", "US"])
        self.assertEqual((seen["variant_id"], seen["stock_status"]), (21, "preorder"))

    def test_ambiguous_listing_is_refused(self):
        with self.assertRaises(FetchError):
            observe(CONFIGS, variant_terms=["500GB"])

    def test_no_matching_variant_is_refused(self):
        with self.assertRaises(FetchError):
            observe(CONFIGS, variant_terms=["32G", "US"])

    def test_preorder_is_its_own_stock_status(self):
        seen = observe(CONFIGS, variant_terms=["US"])
        self.assertEqual(seen["stock_status"], "preorder")

    def test_compare_at_price_is_ignored(self):
        seen = observe(CONFIGS, variant_terms=["US"])
        self.assertEqual(seen["price"], "389.00")

    def test_unavailable_variant_is_out_of_stock(self):
        product = {
            "variants": [variant("Default Title", "3725Z", 9443, available=False)]
        }
        self.assertEqual(observe(product, mpn="3725Z")["stock_status"], "out_of_stock")

    def test_missing_availability_is_unknown(self):
        product = {
            "variants": [variant("Default Title", "3725Z", 9443, available=None)]
        }
        self.assertEqual(observe(product, mpn="3725Z")["stock_status"], "unknown")

    def test_exact_sku_wins_over_bundles_containing_it(self):
        product = {
            "variants": [
                variant("Light & Sheath", "K05ALMOC21& A03PCBE011", 12593, vid=1),
                variant("Light", "K05ALMOC21", 10799, vid=2),
                variant("Light & Dot", "K05ALMOC21& K09ALGYC32", 14699, vid=3),
            ]
        }
        seen = observe(product, mpn="K05ALMOC21")
        self.assertEqual((seen["variant_id"], seen["price"]), (2, "107.99"))

    def test_part_number_found_only_in_bundles_is_ambiguous(self):
        product = {
            "variants": [
                variant("Light & Sheath", "K05ALMOC21& A03PCBE011", 12593, vid=1),
                variant("Light & Dot", "K05ALMOC21& K09ALGYC32", 14699, vid=2),
            ]
        }
        with self.assertRaises(FetchError):
            observe(product, mpn="K05ALMOC21")

    def test_zero_price_is_refused(self):
        product = {"variants": [variant("Default Title", "3725Z", 0)]}
        with self.assertRaises(FetchError):
            observe(product, mpn="3725Z")


if __name__ == "__main__":
    unittest.main()
