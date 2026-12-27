# Grandview

Private, multi-device home dashboard: clock, weather, calendar, sports and price tracking (formerly "Price Dashboard"; the repos, folders and Worker still use `price-dashboard`). Full plan, decisions and phases: see `Plan.md` (read it first).

## Conventions
- Python, standard library where possible. Format and lint with Ruff.
- CSV files are the source of truth. `registry/build_db.py` rebuilds SQLite from them; never edit the database directly. `*.db` is gitignored.
- Match products by manufacturer part number, never by title.
- Compare landed cost (price + shipping + known import fees), not sticker price. Ignore "compare-at" prices.
- Stock status is one of: `in_stock`, `out_of_stock`, `preorder`, `unknown`.
- The page is Svelte 5 built with Vite (not SvelteKit); see "Front end: Svelte" in `Plan.md`. The security policy (`site/public/_headers`) allows no inline scripts and no static `style="…"` attributes; use `style:` directives.
- "Store" always means a shop (`stores.csv`, `store_id`). Svelte shared state lives in `*.svelte.js` modules named for what they hold (e.g. `watchlist.svelte.js`), using runes; never `svelte/store`, and never call them stores.

## Public vs. private
- This repo (code) is public and open source, under the most permissive license.
- Location is personal data: anything in this repo says only "Pittsburgh". The actual place and its coordinates live in the private repo's config.
- Watchlist and price history live in a separate private repo. Never commit personal data, API keys, or tokens here; use GitHub Actions secrets.

## Hosting
- Cloudflare Workers serving `dist/` (the page built from `site/`) as static assets (`wrangler.jsonc`), protected by Cloudflare Access (email one-time code) on the free `*.workers.dev` address. No custom domain. Not Cloudflare Pages, which Cloudflare now labels legacy.
- Account signup and Access settings in the Cloudflare dashboard are done by the owner; ask when a step needs them.

## Current step
Hosting is done: the placeholder page is deployed through Workers, behind Access, verified on phone and PC, and the Cloudflare build reads the private data repo (`scripts/fetch_private_data.py`, build secret `DATA_REPO_TOKEN`). Phase 1 (header) is built: clock, weather, calendar, price status, local sports and an NFL section. The page is in `site/` (`index.html`; `src/` bundled by Vite; `public/` copied unchanged, including the plain scripts not yet moved to Svelte); `scripts/build.py` (the Cloudflare build command) generates `site/public/config.json` and `site/public/data.json` from the private repo, then runs `npm run build` into `dist/`; `worker/` serves `/api/sports`, `/api/game` (one game in full), `/api/team` (one team's season, division and news) and `/api/standings` (a league's divisions with playoff seeds; ESPN-specific code only in `worker/espn.js`, team news feed only in `worker/news.js`). The sports sections are Svelte components in `site/src/sports/`, fed by one shared state module (`site/src/lib/sports.svelte.js`). Tapping a game or a team name opens it in full in one shared dialog (`site/src/view/SportsDialog.svelte` with `GameDetail.svelte` and `TeamDetail.svelte`, state in `site/src/lib/sportsView.svelte.js`, address `#game/<league>/<id>` or `#team/<league>/<abbr>`); a game refreshes every 15 seconds while live, and each step between teams and games is a history entry. Open tabs reload themselves when idle after a new version goes out (`site/src/lib/update.js`; the version is a fingerprint of the code under `site/`, made in `vite.config.js`, leaving out the generated `config.json` and `data.json`: any new generated file must be left out there too, or every price update would reload every tab). Phase 2 is under way: the Shopify fetcher (`fetchers/shopify.py`) and the structured-data fetcher (`fetchers/structured.py`) track the private watchlist, `scripts/check_prices.py` appends to the private repo's `data/prices.csv` (scheduled every 3 hours by the private repo's `.github/workflows/check-prices.yml`, which then calls the Cloudflare deploy hook; its last output is in the private repo's `data/last_check.log`), and the dashboard shows watchlist cards. An item can accept several colors (one listing per color, each with its own `part`); clicking a card opens its full detail view (`site/public/detail.js`). The camelcamelcamel fetcher (`fetchers/camel_rss.py`) reads Amazon prices (camelcamelcamel) and Walmart prices (camelmart, same alerts ID) from the owner's private alerts feed, whose address comes only from the `CAMEL_ALERTS_URL` environment variable (never print it or write it to a file). Still to do in Phase 2: eBay fetcher (waiting on the owner's eBay developer approval). Big chains (Lowe's, Ace, Zoro and others) block scripts and wait for Phase 4. The page is moving to Svelte one section at a time: Step 1 (Svelte + Vite) and Step 2a (sports ported to Svelte, no visible change) are done; 2b (the NFL week view, the ticker and a compact local sports section) is done too, and so are 2c (betting lines) and 2d (the team view). So is 2e, standings and the playoff picture, as tabs in the NFL section (`site/src/standings/`). 2f is done too (previews, injuries, box scores, recaps and highlights in the game view), which completes Step 2. Next: decide on Tailwind and new themes with the owner, then Step 3, the header cards (see `Plan.md`, "Front end: Svelte").

## Checks
- `ruff format . && ruff check .`, then `python -m unittest discover tests`, then `npm run build`.
- `python scripts/check_prices.py --dry-run` reads every listing from the real stores without writing. `CAMEL_ALERTS_URL` is a Windows user variable; a shell started before it was set can load it with `$env:CAMEL_ALERTS_URL = [Environment]::GetEnvironmentVariable('CAMEL_ALERTS_URL','User')`.

## Local preview
- `python scripts/build.py`, then `npx wrangler dev` (serves `dist/` and the Worker on port 8787).
- While editing the page: keep `npx wrangler dev` running and also run `npm run dev` (`http://localhost:5173`, reloads on every save, forwards `/api` to Wrangler). Use `localhost`, not `127.0.0.1`: Vite listens on IPv6.
- Node and npm packages: Node version in `.node-version` (same on this PC and Cloudflare). After `package-lock.json` changes, run `npm ci`.
