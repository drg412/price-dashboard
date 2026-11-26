"""Read one product from a Shopify store.

Uses the storefront's per-product endpoint, /products/{handle}.js. (The bulk
/products.json listing is refused with HTTP 429 on the stores tested.) That
endpoint gives each variant's SKU, barcode, selling price, compare-at price
and availability. It does not give shipping cost or currency.

The listing names the product by its handle; this module then checks that the
page really is the wanted item before reporting a price:

- with one variant, or several, the "variant" terms pick exactly one;
- when the item has a manufacturer part number, the variant's SKU must
  contain it (compared with spaces and punctuation removed).
"""

import functools
import json
import re
import urllib.error
import urllib.request
from decimal import Decimal

from . import USER_AGENT, FetchError, listing_part, normalize_part

PREORDER_WORDS = ("pre-order", "preorder", "pre order")


# Several colors can share one page; a run asks the store for it only once.
@functools.lru_cache(maxsize=64)
def load_product(store_url: str, handle: str) -> dict:
    url = f"{store_url.rstrip('/')}/products/{handle}.js"
    request = urllib.request.Request(
        url, headers={"Accept": "application/json", "User-Agent": USER_AGENT}
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as err:
        raise FetchError(f"store answered HTTP {err.code}") from err
    except (urllib.error.URLError, TimeoutError) as err:
        raise FetchError(f"could not reach the store: {err}") from err
    except json.JSONDecodeError as err:
        raise FetchError("store did not return product data") from err


def variant_options(variant: dict) -> list[str]:
    options = variant.get("options")
    if not options:
        options = str(variant.get("title") or "").split(" / ")
    return [str(option) for option in options]


def term_matches(term: str, option: str) -> bool:
    """A term matches an option it equals, or (if longer than 2 characters)
    one that contains it. A short term such as 'US' must be the option's whole
    first word, so it matches 'US (Pre-order)' but not 'USB' or 'AU'."""
    term, option = term.strip().lower(), option.strip().lower()
    if term == option:
        return True
    if len(term) > 2:
        return term in option
    return re.match(rf"{re.escape(term)}(?![a-z0-9])", option) is not None


def pick_variant(product: dict, terms: list[str], mpn: str = "") -> dict:
    """Return the single variant whose options satisfy every term.

    A variant whose SKU is exactly the part number takes priority, so a page
    selling "K05ALMOC21" beside the bundle "K05ALMOC21&K09ALGYC32" resolves to
    the item alone.
    """
    variants = product.get("variants") or []
    if not variants:
        raise FetchError("product has no variants")
    wanted = normalize_part(mpn)
    exact = [
        variant
        for variant in variants
        if wanted and normalize_part(str(variant.get("sku") or "")) == wanted
    ]
    matches = [
        variant
        for variant in exact or variants
        if all(
            any(term_matches(term, option) for option in variant_options(variant))
            for term in terms
        )
    ]
    if len(matches) == 1:
        return matches[0]
    if not matches:
        raise FetchError(f"no variant matches {terms}")
    raise FetchError(
        f"{len(matches)} variants match {terms or 'the listing'}; "
        "add variant terms to pick exactly one"
    )


def check_part_number(variant: dict, mpn: str) -> None:
    wanted = normalize_part(mpn)
    if not wanted:
        return
    sku = normalize_part(str(variant.get("sku") or ""))
    if wanted not in sku:
        raise FetchError(
            f"part number mismatch: wanted {mpn!r}, page has SKU {variant.get('sku')!r}"
        )


def stock_status(variant: dict) -> str:
    text = " ".join(
        [str(variant.get("title") or ""), *variant_options(variant)]
    ).lower()
    if any(word in text for word in PREORDER_WORDS):
        return "preorder"
    available = variant.get("available")
    if available is True:
        return "in_stock"
    if available is False:
        return "out_of_stock"
    return "unknown"


def observe(
    product: dict, *, mpn: str = "", variant_terms: list[str] | None = None
) -> dict:
    """Turn product data into price, stock status and the matched variant id."""
    variant = pick_variant(product, variant_terms or [], mpn)
    check_part_number(variant, mpn)
    cents = variant.get("price")
    if not isinstance(cents, int) or cents <= 0:
        raise FetchError(f"unexpected price value {cents!r}")
    # "compare_at_price" is deliberately ignored: it is a reference price the
    # store chooses, not something the item ever sold for.
    return {
        "price": str((Decimal(cents) / 100).quantize(Decimal("0.01"))),
        "stock_status": stock_status(variant),
        "variant_id": variant.get("id"),
        "variant_count": len(product.get("variants") or []),
    }


def fetch(store_url: str, listing: dict, item: dict) -> dict:
    handle = listing["locator"].strip()
    terms = [t.strip() for t in (listing.get("variant") or "").split(";") if t.strip()]
    product = load_product(store_url, handle)
    seen = observe(product, mpn=listing_part(listing, item), variant_terms=terms)

    source_url = f"{store_url.rstrip('/')}/products/{handle}"
    if seen["variant_count"] > 1 and seen["variant_id"]:
        source_url += f"?variant={seen['variant_id']}"
    return {
        "price": seen["price"],
        "shipping": "",  # not available from product data
        "currency": (listing.get("currency") or "USD").strip().upper(),
        "stock_status": seen["stock_status"],
        "source_url": source_url,
    }
