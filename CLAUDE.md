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
Hosting is done: the placeholder page is deployed through Workers, behind Access, verified on phone and PC, and the Cloudflare build reads the private data repo (`scripts/fetch_private_data.py`, build secret `DATA_REPO_TOKEN`). Phase 1 header is built except sports scores: clock, weather, calendar and price status in `site/`, with `scripts/build.py` (the Cloudflare build command) generating `site/config.json` and `site/data.json` from the private repo. Next: sports scores (Plan.md → Phase 1), which adds the first Worker code.
