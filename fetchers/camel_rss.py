"""Read Amazon prices from a camelcamelcamel "Product Alerts" RSS feed.

camelcamelcamel's web pages turn scripts away, and its per-product feeds are
gone, but each account has an alerts feed. It lists every price watch that is
at or below its desired price, each with the current Amazon price:

    <item>
      <title>KNIPEX 87 01 250, 10 in. Cobra ... is now available for $35.99</title>
      <description>... currently: $35.99 ...
        <a href="https://camelcamelcamel.com/product/B000X4J2H0">...</a></description>
    </item>

So a watch whose desired price is set above the Amazon price appears on every
check. A watch above its desired price is missing from the feed, which is
reported as a failure rather than guessed at.

The feed's address contains a private ID, so it is never stored in a file: it
comes from the CAMEL_ALERTS_URL environment variable (a GitHub Actions secret
when run there), and it must never appear in an error message.

A listing's locator is the product's Amazon ID (ASIN). The entry is found by
its camelcamelcamel product link, and its title must contain the part number.
"""

import functools
import os
import re
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from decimal import Decimal, InvalidOperation

from . import USER_AGENT, FetchError, listing_part, normalize_part

FEED_VARIABLE = "CAMEL_ALERTS_URL"


@functools.lru_cache(maxsize=1)
def load_feed(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.read()
    except urllib.error.HTTPError as err:
        raise FetchError(f"alerts feed answered HTTP {err.code}") from None
    except (urllib.error.URLError, TimeoutError):
        raise FetchError("could not reach the alerts feed") from None


def feed_entries(feed: bytes) -> list[dict]:
    try:
        root = ET.fromstring(feed)
    except ET.ParseError as err:
        raise FetchError("alerts feed is not valid XML") from err
    return [
        {
            "title": item.findtext("title") or "",
            "description": item.findtext("description") or "",
        }
        for item in root.iter("item")
    ]


def observe(entries: list[dict], *, asin: str, mpn: str = "") -> dict:
    """Find the entry for one Amazon product and read its current price."""
    asin = asin.strip().upper()
    if not re.fullmatch(r"[A-Z0-9]{10}", asin):
        raise FetchError(f"locator {asin!r} is not an Amazon ID (ASIN)")
    link = re.compile(rf"camelcamelcamel\.com/product/{asin}(?![A-Za-z0-9])")
    found = [entry for entry in entries if link.search(entry["description"])]
    if not found:
        raise FetchError(
            "not in the alerts feed; the Amazon price is above the watch's "
            "desired price, or there is no watch for this product"
        )
    if len(found) > 1:
        raise FetchError(f"{len(found)} alerts feed entries name {asin}")
    entry = found[0]

    wanted = normalize_part(mpn)
    if wanted and wanted not in normalize_part(entry["title"]):
        raise FetchError(f"part number {mpn!r} is not in the title {entry['title']!r}")

    match = re.search(r"currently:\s*\$\s*([\d,]+(?:\.\d+)?)", entry["description"])
    if not match:
        raise FetchError("alerts feed entry has no current price")
    try:
        price = Decimal(match.group(1).replace(",", ""))
    except InvalidOperation as err:
        raise FetchError(f"unexpected price {match.group(1)!r}") from err
    if price <= 0:
        raise FetchError(f"unexpected price {price}")
    return {
        "price": str(price.quantize(Decimal("0.01"))),
        # The watch is on the "Amazon" price, which exists only while Amazon
        # itself sells the product.
        "stock_status": "in_stock",
    }


def fetch(store_url: str, listing: dict, item: dict) -> dict:
    url = os.environ.get(FEED_VARIABLE, "").strip()
    if not url:
        raise FetchError(f"set {FEED_VARIABLE} to the camelcamelcamel alerts feed")
    asin = listing["locator"].strip().upper()
    seen = observe(
        feed_entries(load_feed(url)), asin=asin, mpn=listing_part(listing, item)
    )
    return {
        "price": seen["price"],
        "shipping": "",  # not in the feed
        "currency": "USD",
        "stock_status": seen["stock_status"],
        "source_url": f"{store_url.rstrip('/')}/dp/{asin}",
    }
