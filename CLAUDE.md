# Price Dashboard

Private, multi-device price-tracking dashboard. Full plan, decisions and phases: see `Plan.md` (read it first).

## Conventions
- Python, standard library where possible. Format and lint with Ruff.
- CSV files are the source of truth. `registry/build_db.py` rebuilds SQLite from them; never edit the database directly. `*.db` is gitignored.
- Match products by manufacturer part number, never by title.
- Compare landed cost (price + shipping + known import fees), not sticker price. Ignore "compare-at" prices.
- Stock status is one of: `in_stock`, `out_of_stock`, `preorder`, `unknown`.

## Public vs. private
- This repo (code) is public and open source, under the most permissive license.
- Location is personal data: anything in this repo says only "Pittsburgh". The actual place and its coordinates live in the private repo's config.
- Watchlist and price history live in a separate private repo. Never commit personal data, API keys, or tokens here; use GitHub Actions secrets.

## Hosting
- Cloudflare Workers serving `site/` as static assets (`wrangler.jsonc`), protected by Cloudflare Access (email one-time code) on the free `*.workers.dev` address. No custom domain. Not Cloudflare Pages, which Cloudflare now labels legacy.
- Account signup and Access settings in the Cloudflare dashboard are done by the owner; ask when a step needs them.

## Current step
Hosting is done: the placeholder page is deployed through Workers, behind Access, verified on phone and PC, and the Cloudflare build reads the private data repo (`scripts/fetch_private_data.py`, build secret `DATA_REPO_TOKEN`). Phase 1 (header) is built: clock, weather, calendar, price status, local sports and an NFL section. The page is in `site/`; `scripts/build.py` (the Cloudflare build command) generates `site/config.json` and `site/data.json` from the private repo; `worker/` serves `/api/sports` and `/api/game` (one game in full; ESPN-specific code only in `worker/espn.js`, team news feed only in `worker/news.js`). Tapping a game opens it in full (`site/game.js`, address `#game/<league>/<id>`), refreshing every 15 seconds while live. Phase 2 is under way: the Shopify fetcher (`fetchers/shopify.py`) and the structured-data fetcher (`fetchers/structured.py`) track the private watchlist, `scripts/check_prices.py` appends to the private repo's `data/prices.csv` (scheduled every 3 hours by the private repo's `.github/workflows/check-prices.yml`, which then calls the Cloudflare deploy hook; its last output is in the private repo's `data/last_check.log`), and the dashboard shows watchlist cards. An item can accept several colors (one listing per color, each with its own `part`); clicking a card opens its full detail view (`site/detail.js`). The camelcamelcamel fetcher (`fetchers/camel_rss.py`) reads Amazon prices (camelcamelcamel) and Walmart prices (camelmart, same alerts ID) from the owner's private alerts feed, whose address comes only from the `CAMEL_ALERTS_URL` environment variable (never print it or write it to a file). Still to do in Phase 2: eBay fetcher (waiting on the owner's eBay developer approval). Big chains (Lowe's, Ace, Zoro and others) block scripts and wait for Phase 4.

## Checks
- `ruff format . && ruff check .`, then `python -m unittest discover tests`.
- `python scripts/check_prices.py --dry-run` reads every listing from the real stores without writing. `CAMEL_ALERTS_URL` is a Windows user variable; a shell started before it was set can load it with `$env:CAMEL_ALERTS_URL = [Environment]::GetEnvironmentVariable('CAMEL_ALERTS_URL','User')`.

## Local preview
- `python scripts/build.py`, then `npx wrangler@3 dev` (this PC's Node 20 is too old for Wrangler 4). `python -m http.server --directory site` also works but has no `/api/sports` or `/api/game`.
