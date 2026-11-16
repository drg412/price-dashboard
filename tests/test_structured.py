"""Tests for the structured-data fetcher's parsing rules. No network access.

Run with:  python -m unittest discover tests
"""

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fetchers import FetchError
from fetchers.structured import fetch, observe


def page(*documents) -> str:
    blocks = "".join(
        f'<script type="application/ld+json">{json.dumps(doc)}</script>'
        for doc in documents
    )
    return f"<html><head>{blocks}</head><body>Visible text $999.99</body></html>"


def product(
    mpn="4000-6", price="21.99", availability="https://schema.org/InStock", **extra
):
    return {
        "@context": "https://schema.org",
        "@type": "Product",
        "name": "Leader Hose",
        "sku": "2390227",
        "mpn": mpn,
        "offers": {
            "@type": "Offer",
            "price": price,
            "priceCurrency": "USD",
            "availability": availability,
        },
        **extra,
    }


class Observe(unittest.TestCase):
    def test_reads_price_currency_and_stock(self):
        seen = observe(page(product()), mpn="4000-6")
        self.assertEqual(
            seen, {"price": "21.99", "currency": "USD", "stock_status": "in_stock"}
        )

    def test_part_number_is_compared_without_punctuation(self):
        self.assertEqual(observe(page(product()), mpn="4000 6")["price"], "21.99")

    def test_store_sku_can_match_instead_of_mpn(self):
        self.assertEqual(
            observe(page(product(mpn=None)), mpn="2390227")["price"], "21.99"
        )

    def test_wrong_part_number_is_refused(self):
        with self.assertRaises(FetchError):
            observe(page(product()), mpn="4001-25")

    def test_product_nested_in_a_graph_is_found(self):
        doc = {"@graph": [{"@type": "WebPage"}, product()]}
        self.assertEqual(observe(page(doc), mpn="4000-6")["price"], "21.99")

    def test_matching_product_is_chosen_among_several(self):
        html = page(product(mpn="4001-25", price="39.99"), product())
        self.assertEqual(observe(html, mpn="4000-6")["price"], "21.99")

    def test_several_products_without_a_part_number_is_refused(self):
        with self.assertRaises(FetchError):
            observe(page(product(), product(mpn="4001-25")))

    def test_page_without_structured_data_is_refused(self):
        with self.assertRaises(FetchError):
            observe("<html><body>$21.99</body></html>", mpn="4000-6")

    def test_broken_block_beside_a_good_one_is_skipped(self):
        html = '<script type="application/ld+json">{not json</script>' + page(product())
        self.assertEqual(observe(html, mpn="4000-6")["price"], "21.99")

    def test_availability_values(self):
        cases = {
            "https://schema.org/OutOfStock": "out_of_stock",
            "http://schema.org/PreOrder": "preorder",
            "InStock": "in_stock",
            "": "unknown",
        }
        for value, expected in cases.items():
            seen = observe(page(product(availability=value)), mpn="4000-6")
            self.assertEqual(seen["stock_status"], expected, value)

    def test_price_range_is_refused(self):
        item = product()
        item["offers"] = {
            "@type": "AggregateOffer",
            "lowPrice": "19.99",
            "highPrice": "24.99",
        }
        with self.assertRaises(FetchError):
            observe(page(item), mpn="4000-6")

    def test_single_offer_in_a_list_is_accepted(self):
        item = product()
        item["offers"] = [item["offers"]]
        self.assertEqual(observe(page(item), mpn="4000-6")["price"], "21.99")


class Fetch(unittest.TestCase):
    def test_address_on_another_site_is_refused_before_any_request(self):
        listing = {"locator": "https://example.com/p/hose"}
        with self.assertRaises(FetchError):
            fetch("https://celebrationhardware.com", listing, {"mpn": "4000-6"})

    def test_plain_http_address_is_refused(self):
        listing = {"locator": "http://celebrationhardware.com/p/hose"}
        with self.assertRaises(FetchError):
            fetch("https://celebrationhardware.com", listing, {"mpn": "4000-6"})


if __name__ == "__main__":
    unittest.main()
