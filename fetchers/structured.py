"""Read a price from the structured data (schema.org JSON-LD) on a product page.

Many stores embed a machine-readable description of the product in the page
for search engines: name, part number, price, currency and availability.
This fetcher reads that instead of scraping the visible page, so it works on
any store that publishes it and answers a plain request.

The listing's locator is the full https address of the product page. When the
item has a manufacturer part number, the page's "mpn" or "sku" must match it
(compared with spaces and punctuation removed) or nothing is recorded.
"""

import functools
import json
import re
import urllib.error
import urllib.request
from decimal import Decimal, InvalidOperation
from urllib.parse import urlsplit

from . import USER_AGENT, FetchError, listing_part, normalize_part

LD_JSON = re.compile(
    r"<script[^>]+type=[\"']application/ld\+json[\"'][^>]*>(.*?)</script>",
    re.DOTALL | re.IGNORECASE,
)

# schema.org availability values, without the "https://schema.org/" prefix.
AVAILABILITY = {
    "instock": "in_stock",
    "limitedavailability": "in_stock",
    "onlineonly": "in_stock",
    "instoreonly": "in_stock",
    "outofstock": "out_of_stock",
    "soldout": "out_of_stock",
    "discontinued": "out_of_stock",
    "backorder": "out_of_stock",
    "preorder": "preorder",
    "presale": "preorder",
}


# Several versions can share one page; a run asks the store for it only once.
@functools.lru_cache(maxsize=64)
def load_page(url: str) -> str:
    request = urllib.request.Request(
        url, headers={"Accept": "text/html", "User-Agent": USER_AGENT}
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as err:
        raise FetchError(f"store answered HTTP {err.code}") from err
    except (urllib.error.URLError, TimeoutError) as err:
        raise FetchError(f"could not reach the store: {err}") from err


def walk(node):
    """Yield every dict in a parsed JSON-LD document, however deeply nested."""
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from walk(value)
    elif isinstance(node, list):
        for value in node:
            yield from walk(value)


def is_type(node: dict, name: str) -> bool:
    kind = node.get("@type")
    return kind == name or (isinstance(kind, list) and name in kind)


def products(html: str) -> list[dict]:
    found = []
    for block in LD_JSON.findall(html):
        try:
            data = json.loads(block.strip())
        except json.JSONDecodeError:
            continue  # some pages carry a broken block beside a good one
        found.extend(node for node in walk(data) if is_type(node, "Product"))
    return found


def matches_part(product: dict, mpn: str) -> bool:
    wanted = normalize_part(mpn)
    return any(
        normalize_part(str(product.get(key) or "")) == wanted for key in ("mpn", "sku")
    )


def offer_of(product: dict) -> dict:
    offers = product.get("offers")
    if isinstance(offers, list):
        offers = [o for o in offers if isinstance(o, dict)]
        if len(offers) != 1:
            raise FetchError(f"page lists {len(offers)} offers; expected exactly one")
        offers = offers[0]
    if not isinstance(offers, dict):
        raise FetchError("product has no offer")
    return offers


def price_of(offer: dict) -> str:
    raw = offer.get("price")
    # A price range only means one thing when both ends are the same.
    if (
        raw is None
        and is_type(offer, "AggregateOffer")
        and offer.get("lowPrice") == offer.get("highPrice")
    ):
        raw = offer.get("lowPrice")
    try:
        price = Decimal(str(raw).replace(",", "").strip())
    except InvalidOperation as err:
        raise FetchError(f"unexpected price value {raw!r}") from err
    if not price.is_finite() or price <= 0:
        raise FetchError(f"unexpected price value {raw!r}")
    return str(price.quantize(Decimal("0.01")))


def stock_status(offer: dict) -> str:
    value = str(offer.get("availability") or "")
    key = value.rsplit("/", 1)[-1].strip().lower()
    return AVAILABILITY.get(key, "unknown")


def observe(html: str, *, mpn: str = "") -> dict:
    """Turn a product page into price, currency and stock status."""
    found = products(html)
    if not found:
        raise FetchError("page has no structured product data")
    if mpn:
        matching = [p for p in found if matches_part(p, mpn)]
        if not matching:
            seen = sorted({str(p.get("mpn") or p.get("sku")) for p in found})
            raise FetchError(f"part number mismatch: wanted {mpn!r}, page has {seen}")
        found = matching
    if len(found) != 1:
        raise FetchError(f"page describes {len(found)} products; expected exactly one")

    offer = offer_of(found[0])
    return {
        "price": price_of(offer),
        "currency": str(offer.get("priceCurrency") or "USD").strip().upper(),
        "stock_status": stock_status(offer),
    }


def fetch(store_url: str, listing: dict, item: dict) -> dict:
    url = listing["locator"].strip()
    page, store = urlsplit(url), urlsplit(store_url)
    host = lambda parts: parts.netloc.lower().removeprefix("www.")
    if page.scheme != "https" or host(page) != host(store):
        raise FetchError(
            "listing address must be an https page on the store's own site"
        )

    seen = observe(load_page(url), mpn=listing_part(listing, item))
    return {
        "price": seen["price"],
        "shipping": "",  # not part of the product's structured data
        "currency": seen["currency"],
        "stock_status": seen["stock_status"],
        "source_url": url,
    }
