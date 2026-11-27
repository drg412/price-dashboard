"""Tests for the camelcamelcamel alerts feed fetcher. No network access.

Run with:  python -m unittest discover tests
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fetchers import FetchError
from fetchers.camel_rss import feed_entries, feed_url, observe, tracker_for


def entry(title, asin, current="$35.99", host="camelcamelcamel.com"):
    return f"""
    <item>
      <title>{title} is now available for {current}</title>
      <description><![CDATA[<p>Prices:<ul><li>at time of tracking: $39.99</li>
        <li>how much you wanted to pay: $60.00</li>
        <li>currently: {current} (actual savings: 40.02%)</li></ul></p>
        <p>Useful URLs:<a href="http://camelcamelcamel.com/track/abc?">Price watch page</a>,
        <a href="https://camelcamelcamel.com/product/0XYZ/go">Amazon.com</a>,
        <a href="https://{host}/product/{asin}">{host}</a></p>]]>
      </description>
    </item>"""


def feed(*items):
    return (
        '<?xml version="1.0"?><rss version="2.0"><channel><title>Product Alerts</title>'
        + "".join(items)
        + "</channel></rss>"
    ).encode()


PLIERS = entry("KNIPEX 87 01 250, 10 in. Cobra Water Pump Pliers", "B000X4J2H0")
OTHER = entry("Something else 1234", "B000X4J2H1", current="$1,234.50")


GPU = entry(
    "PNY NVIDIA GeForce RTX 5070 OC Triple Fan, Graphics Card 12GB GDDR7",
    "15371260951",
    current="$899.00",
    host="camelmart.com",
)
WALMART = {"tracker_host": "camelmart.com", "id_pattern": r"\d{5,15}"}


class Observe(unittest.TestCase):
    def test_reads_the_current_price_of_the_named_product(self):
        seen = observe(feed_entries(feed(OTHER, PLIERS)), product_id="B000X4J2H0")
        self.assertEqual(seen, {"price": "35.99", "stock_status": "in_stock"})

    def test_prices_with_thousands_separators(self):
        seen = observe(feed_entries(feed(OTHER)), product_id="B000X4J2H1")
        self.assertEqual(seen["price"], "1234.50")

    def test_part_number_must_be_in_the_title(self):
        entries = feed_entries(feed(PLIERS))
        seen = observe(entries, product_id="B000X4J2H0", mpn="87 01 250")
        self.assertEqual(seen["price"], "35.99")
        with self.assertRaises(FetchError):
            observe(entries, product_id="B000X4J2H0", mpn="87 02 250")

    def test_a_longer_amazon_id_does_not_match(self):
        longer = entry("KNIPEX 87 01 250", "B000X4J2H0X")
        with self.assertRaises(FetchError):
            observe(feed_entries(feed(longer)), product_id="B000X4J2H0")

    def test_missing_product_is_refused(self):
        with self.assertRaises(FetchError) as caught:
            observe(feed_entries(feed(OTHER)), product_id="B000X4J2H0")
        self.assertIn("desired price", str(caught.exception))

    def test_locator_must_be_an_amazon_id(self):
        with self.assertRaises(FetchError):
            observe(feed_entries(feed(PLIERS)), product_id="knipex")

    def test_entry_without_a_current_price_is_refused(self):
        broken = PLIERS.replace("currently:", "earlier:")
        with self.assertRaises(FetchError):
            observe(feed_entries(feed(broken)), product_id="B000X4J2H0")

    def test_walmart_item_number_on_camelmart(self):
        seen = observe(feed_entries(feed(GPU)), product_id="15371260951", **WALMART)
        self.assertEqual(seen["price"], "899.00")

    def test_a_walmart_number_does_not_match_a_longer_one(self):
        with self.assertRaises(FetchError):
            observe(feed_entries(feed(GPU)), product_id="1537126095", **WALMART)

    def test_an_amazon_link_does_not_count_on_camelmart(self):
        amazon_side = entry("Same title", "15371260951")
        with self.assertRaises(FetchError):
            observe(
                feed_entries(feed(amazon_side)), product_id="15371260951", **WALMART
            )


class Trackers(unittest.TestCase):
    BASE = "https://camelcamelcamel.com/alerts/abc123.xml"

    def test_camelmart_feed_uses_the_same_alerts_id(self):
        self.assertEqual(
            feed_url(self.BASE, "camelmart.com"),
            "https://camelmart.com/alerts/abc123.xml",
        )

    def test_feed_variable_must_be_a_camelcamelcamel_alerts_feed(self):
        with self.assertRaises(FetchError) as caught:
            feed_url("https://example.com/alerts/abc123.xml", "camelmart.com")
        self.assertNotIn("abc123", str(caught.exception))

    def test_stores_map_to_their_trackers(self):
        self.assertEqual(tracker_for("https://www.walmart.com")[0], "camelmart.com")
        self.assertEqual(
            tracker_for("https://www.amazon.com")[0], "camelcamelcamel.com"
        )
        with self.assertRaises(FetchError):
            tracker_for("https://www.target.com")

    def test_bad_xml_is_refused(self):
        with self.assertRaises(FetchError):
            feed_entries(b"<html>Just a moment...</html")


if __name__ == "__main__":
    unittest.main()
