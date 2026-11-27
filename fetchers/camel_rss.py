"""Read Amazon and Walmart prices from camelcamelcamel's "Product Alerts" feeds.

camelcamelcamel (Amazon) and its sister site camelmart (Walmart) turn scripts
away from their web pages, and their per-product feeds are gone, but each
account has an alerts feed. It lists every price watch that is at or below its
desired price, each with the current price:

    <item>
      <title>KNIPEX 87 01 250, 10 in. Cobra ... is now available for $35.99</title>
      <description>... currently: $35.99 ...
        <a href="https://camelcamelcamel.com/product/B000X4J2H0">...</a></description>
    </item>

So a watch whose desired price is set above the store's price appears on every
check. A watch above its desired price is missing from the feed, which is
reported as a failure rather than guessed at.

Both sites share one login and one alerts ID; only the host differs. The feed's
address contains that private ID, so it is never stored in a file: it comes
from the CAMEL_ALERTS_URL environment variable (the camelcamelcamel address; a
GitHub Actions secret when run there), and it must never appear in an error
message.

A listing's locator is the store's own product ID: the ASIN on Amazon, the item
number on Walmart. The entry is found by its product link, and when the item
has a part number, the entry's title must contain it.
"""

import functools
import os
import re
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from decimal import Decimal, InvalidOperation
from urllib.parse import urlsplit, urlunsplit

from . import USER_AGENT, FetchError, listing_part, normalize_part

FEED_VARIABLE = "CAMEL_ALERTS_URL"
FEED_HOST = "camelcamelcamel.com"

# Store host -> (tracker host, product ID pattern, product page path on the store)
TRACKERS = {
    "www.amazon.com": ("camelcamelcamel.com", r"[A-Z0-9]{10}", "/dp/{id}"),
    "www.walmart.com": ("camelmart.com", r"\d{5,15}", "/ip/{id}"),
}


def tracker_for(store_url: str) -> tuple[str, str, str]:
    host = urlsplit(store_url).netloc.lower()
    if host not in TRACKERS:
        raise FetchError(f"no camelcamelcamel tracker for {host}")
    return TRACKERS[host]


def feed_url(base: str, tracker_host: str) -> str:
    """The alerts feed on one tracker, from the camelcamelcamel feed address."""
    parts = urlsplit(base.strip())
    if parts.netloc.lower() != FEED_HOST or not parts.path.startswith("/alerts/"):
        raise FetchError(f"{FEED_VARIABLE} is not a camelcamelcamel alerts feed")
    return urlunsplit(parts._replace(netloc=tracker_host))


@functools.lru_cache(maxsize=4)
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


def observe(
    entries: list[dict],
    *,
    product_id: str,
    tracker_host: str = FEED_HOST,
    id_pattern: str = r"[A-Z0-9]{10}",
    mpn: str = "",
) -> dict:
    """Find the entry for one product and read its current price."""
    product_id = product_id.strip().upper()
    if not re.fullmatch(id_pattern, product_id):
        raise FetchError(f"locator {product_id!r} is not a product ID for this store")
    link = re.compile(rf"{re.escape(tracker_host)}/product/{product_id}(?![A-Za-z0-9])")
    found = [entry for entry in entries if link.search(entry["description"])]
    if not found:
        raise FetchError(
            "not in the alerts feed; the price is above the watch's "
            "desired price, or there is no watch for this product"
        )
    if len(found) > 1:
        raise FetchError(f"{len(found)} alerts feed entries name {product_id}")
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
        # The tracked price is the store's own (sold by Amazon, or by Walmart),
        # which exists only while the store itself has the product.
        "stock_status": "in_stock",
    }


def fetch(store_url: str, listing: dict, item: dict) -> dict:
    base = os.environ.get(FEED_VARIABLE, "").strip()
    if not base:
        raise FetchError(f"set {FEED_VARIABLE} to the camelcamelcamel alerts feed")
    tracker_host, id_pattern, page = tracker_for(store_url)
    product_id = listing["locator"].strip().upper()
    seen = observe(
        feed_entries(load_feed(feed_url(base, tracker_host))),
        product_id=product_id,
        tracker_host=tracker_host,
        id_pattern=id_pattern,
        mpn=listing_part(listing, item),
    )
    return {
        "price": seen["price"],
        "shipping": "",  # not in the feed
        "currency": "USD",
        "stock_status": seen["stock_status"],
        "source_url": store_url.rstrip("/") + page.format(id=product_id),
    }
