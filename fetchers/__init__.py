"""Price fetchers. Each one turns a watchlist listing into one price observation.

A fetcher's fetch() returns a dict with these keys, which the price checker
combines with the item, store and time to make a prices.csv row:

    price         decimal string, e.g. "94.43" (the selling price; never a
                  "compare-at" or list price)
    shipping      decimal string, or "" when the fetcher cannot know it
    currency      ISO code, e.g. "USD"
    stock_status  one of STOCK_STATUSES
    source_url    the page a person would open to buy it

A fetcher raises FetchError when it cannot produce a trustworthy observation.
Recording nothing is better than recording a price for the wrong product.
"""

import re

STOCK_STATUSES = ("in_stock", "out_of_stock", "preorder", "unknown")

PRICE_FIELDS = (
    "item_id",
    "store_id",
    "observed_at",
    "price",
    "shipping",
    "currency",
    "stock_status",
    "source_url",
)

USER_AGENT = "price-dashboard (personal price tracker)"


class FetchError(Exception):
    """A listing could not be read, or did not match the item it is meant to be."""


def normalize_part(text: str) -> str:
    """Reduce a part number to letters and digits: '87 01 250' -> '8701250'."""
    return re.sub(r"[^A-Z0-9]", "", (text or "").upper())
