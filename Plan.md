# Grandview — Plan

A private, multi-device home dashboard: clock, weather, calendar, local sports and the NFL, and prices on items I want to buy, checked several times a day across multiple stores, plus (later) a cross-brand comparison search. Named after Grandview Avenue atop Mount Washington, where both inclines end and the whole city is in view. Called "Price Dashboard" until 2026-12-22, when it had outgrown prices; the repos, folders and web address may still carry the old name.

Standalone project. Not built on or tied to any other project.

---

## Decisions so far

| Area | Decision |
|---|---|
| Scheduled checks | GitHub Actions on a schedule (no always-on machine at home) |
| Data storage | CSV files are the source of truth; a script rebuilds a SQLite database from them on each run |
| Store registry | One registry with category tags (not one registry per category): `stores.csv`, `brands.csv`, `store_brands.csv` |
| The word "store" | Always means a shop: it is the shopper's word, used in the data, code and page alike. Considered renaming to "shop" on 2026-12-23 to avoid clashing with Svelte stores; kept, since Svelte 5 uses runes instead and the rename would touch the price history's header for no practical gain. Svelte shared state goes in `*.svelte.js` modules named for what they hold, using runes, never `svelte/store` |
| Product matching | By manufacturer part number, never by title ("KTC" = Kyoto Tool *and* Kipper Tool Company) |
| Amazon | camelcamelcamel account alerts feed (per-product feeds no longer exist); Keepa as backup; paid Amazon data API only if needed |
| Home Depot / Lowe's | Not scraped directly (Akamai blocks it). Read via a search/shopping API later; treat stock as a hint |
| Language / tooling | Python, standard library where possible, Ruff for formatting and linting |
| Page | Svelte 5 built with Vite (not SvelteKit), a deliberate exception to "standard library where possible"; see "Front end: Svelte" |
| Hosting | Cloudflare Workers (static assets) behind Cloudflare Access (email one-time-code login) |
| Public vs. private | Code in a public, open-source repo; watchlist and price history in a private repo |
| Test items | Tone RH3VHS (eBay), a Ko-ken item (Shopify), Knipex Cobra 87 01 250 (camelcamelcamel), Beelink EQ14 N150 16GB/500GB (Shopify + Amazon), Teknor Apex Zero-G 6 ft leader hose (structured data) |
| Alerts | None — items at or below target are highlighted on the dashboard |
| Header calendar | Static month grid with today highlighted; no events |
| Sports | Local teams (scores in season, team news out of season) plus an NFL section (the day's games, or a news ticker). ESPN public endpoints and Bing News RSS via a cached route in the Cloudflare Worker |

---

## Hosting (decided)

**Cloudflare Workers (static assets) + Cloudflare Access.** Cloudflare builds the page from `site/` into `dist/` and deploys it from GitHub on every push (`wrangler.jsonc` names the folder); Access puts a login wall in front of it (email one-time code). Zero Trust's free tier covers up to 50 users.

Originally planned on Cloudflare Pages. Switched on 2026-11-15, before anything was deployed, because the dashboard now labels Pages the legacy workflow and steers new projects to Workers.

Alternatives considered and rejected:
- GitHub Pages from a private repo (paid GitHub Pro) — the site itself is still public; access-controlled Pages needs GitHub Enterprise Cloud.
- GitHub Pages + password-encrypted page (e.g. StaticCrypt) — no real login; data file would need encrypting too.
- Public GitHub Pages — anyone could see the watchlist.

**Public vs. private split:**
- **Code** (fetchers, site, schema) → public repo, open source.
- **Personal data** (watchlist, price history, personal settings such as the weather location) → private repo the build pulls in.

GitHub Actions is free for public repos; private repos get 2,000 free minutes/month, far more than a few short runs a day need.

**First task:** deploy a placeholder page through Workers + Access end to end.
- [x] Protect the free `*.workers.dev` address with Access — no custom domain needed. Done 2026-11-15: in the Worker's "Manage Worker access" dialog, scope **All traffic**, preconfigured policy **Cloudflare account** (only members of the owner's Cloudflare account; never "Email domain"), session length 7 days (the maximum). Needed a one-time Zero Trust signup on the Free plan, which asks for a payment method. Checked: a request with no login is redirected to the Access login page and receives none of the site. Preview addresses are turned off in `wrangler.jsonc`, so there is only one address to protect
- [x] Confirm login works on phone and PC (done 2026-11-15; both show "Login wall: signed in")
- [x] Confirm the build can read the private data repo (done 2026-11-15). The Cloudflare build command is `python3 scripts/build.py`; its first step (`fetch_private_data.py`) downloads the private repo into `private-data/` (gitignored, not published) using a fine-grained GitHub token (read-only Contents on the data repo only) stored as the build secret `DATA_REPO_TOKEN`. The token expires after about a year: generate a new one with the same settings and replace the secret

---

## Architecture

```
GitHub Actions (cron, ~4x/day)
  └─ fetchers/   read prices from each source
       ├─ ebay.py        eBay Browse API (free, 5,000 calls/day)
       ├─ shopify.py     /products/{handle}.js on Shopify stores
       └─ camel_rss.py   camelcamelcamel product RSS feeds (Amazon)
  └─ append new rows → data/prices.csv
  └─ build_db.py → SQLite (registry + watchlist + prices)
  └─ build_site.py → site/public/data.json (current best price per item, history)
  └─ Vite builds site/ → dist/, which Cloudflare serves
  └─ commit + push → host redeploys the static site

Browser (any device)
  └─ index.html reads data.json
  └─ header widgets (clock, weather) run live in the browser
```

### Proposed repo layout

```
price-dashboard/
├── Plan.md
├── registry/            stores.csv, brands.csv, store_brands.csv, schema.sql, build_db.py
├── watchlist/           items.csv, listings.csv
├── data/                prices.csv (append-only price observations)
├── fetchers/            ebay.py, shopify.py, camel_rss.py
├── site/                index.html; src/ (Svelte, styles); public/ (copied as is, incl. data.json)
└── .github/workflows/   check-prices.yml
```

### New tables (added to schema.sql)

**items.csv** — what I want to buy

| column | example |
|---|---|
| id | `tone-rh3vhs` |
| name | Tone 3/8" short swivel ratchet |
| brand_id | `tone` |
| mpn | RH3VHS |
| target_price | 50.00 (optional — leave blank to just track the best price) |
| notes | |

**listings.csv** — where to check each item

| column | example |
|---|---|
| item_id | `tone-rh3vhs` |
| store_id | `ebay` |
| method | `ebay_search` / `shopify_handle` / `camel_rss` |
| locator | search query, product handle, or RSS URL |
| variant | optional; `;`-separated terms that must pick exactly one variant, e.g. `16G; 500GB; US` |
| part | optional; this listing's exact part number, overriding the item's `mpn` |
| version | optional; the label for an interchangeable version, e.g. `Black`. Requires `part` |

An item that doesn't care about color has one listing per accepted color, each with its own exact part number. Same model, material and LED only: a color that changes any of those is a different item. The dashboard headlines the cheapest buyable version.

**prices.csv** — one row per observation, never edited

| column | example |
|---|---|
| item_id | `tone-rh3vhs` |
| store_id | `ebay` |
| observed_at | 2026-11-01T14:00:00Z |
| price | 47.80 |
| shipping | 14.99 |
| currency | USD |
| stock_status | `in_stock` / `out_of_stock` / `preorder` / `unknown` |
| source_url | listing URL |
| part | the listing's `part` (blank if none, and on rows from before this column) |
| version | the listing's `version` (same) |

Landed cost = price + shipping (+ import fees where known). The dashboard compares landed cost, not sticker price.

---

## Phase 1 — Header / general information

Clock, weather and calendar run live in the browser. Sports scores go through a small server-side function (see notes), so they're built last.

- [x] **Date and time** — live clock, America/New_York
- [x] **Location** — Pittsburgh area; the actual place and its coordinates are a config value kept in the private data repo, never in this one
- [x] **Weather** — Open-Meteo: free for non-commercial use, no API key, 10,000 calls/day
  - current temperature + conditions, today's high/low
  - also shown: feels-like temperature, precipitation chance, sunrise/sunset; refreshes every 15 minutes
- [x] **Price status** — "last checked X ago" and "N items at or below target" (reads `data.json`)
- [x] **Calendar** — traditional wall-calendar month grid, current day highlighted
  - Generated in the browser from the date alone: no events, no schedules, no external data
  - Weeks start on Sunday; days from neighboring months shown dimmed or blank
  - Rolls over to the next day/month automatically if the page is left open past midnight
- [x] **Sports** — two sections, built 2026-11-15 (`worker/` serves `/api/sports`; settings are `TEAMS`, `FEATURED_LEAGUE` and `TIMEZONE` in `wrangler.jsonc`). Added 2026-12-20: live football shows who has the ball and the down and distance; tapping any game opens it in full (`/api/game` from ESPN's per-game summary: score by period, current drive, last play, win chance, scoring, team stats, leaders), refreshing every 15 seconds while live and only while open
  - **Local sports:** Steelers (NFL), Penguins (NHL), Pirates (MLB). A team in season shows scores; a team out of season shows a team news feed instead
  - **NFL:** on a day with NFL games, the scores of every game that day; on a day without, a scrolling NFL news ticker. The "day" rolls over at 4 AM so late games stay up
  - **Team news source:** Bing News' public RSS search by team name (`worker/news.js`), because ESPN has no per-team news feed; falls back to ESPN league news. It was Google News until 2026-12-24, but Google's links go through `news.google.com`, which can refuse a visitor's whole network; Bing's carry the article's own address
  - **Source: ESPN's public scoreboard endpoints** (`site.api.espn.com/apis/site/v2/sports/{sport}/{league}/scoreboard`)
    - Free, no API key, one consistent format across NFL, NHL, MLB, NBA, college and more
    - Unofficial: found by reverse-engineering ESPN's apps, no support, can change without notice
  - **Mitigations:**
    - Fetch through a small route in the Cloudflare Worker, not straight from the browser — avoids cross-site browser restrictions and lets responses be cached
    - Cache ~1 minute during games, longer otherwise, so ESPN sees a handful of requests, not one per page view
    - Keep all ESPN-specific code in one adapter file, so swapping sources means changing one file
  - **Fallbacks if ESPN breaks:** TheSportsDB (free, ~100 requests/minute, live data delayed ~5–10 minutes) or API-SPORTS (free tier ~100 requests/day)
  - **Display per team:** live score with period/inning when a game is on; otherwise last result and next game date/time
  - Off-season teams show a single "next game" line above their news feed
- [x] Responsive layout: works at phone width without horizontal scrolling (checked at 390 and 320 px)

---

## Phase 2 — test items

Each test item exercises a **different data source** (or a new wrinkle in one), so the test set proves out the fetchers. Target prices are optional.

| # | Item | Source being tested | Why this one |
|---|---|---|---|
| 1 | Tone RH3VHS 3/8" short swivel ratchet | eBay Browse API | Japan-based exporters list it new with shipping quoted; tests landed-cost math |
| 2 | A Ko-ken item from Freer Tool or Ko-ken USA | Shopify `/products.json` | Tests the adapter that could cover many small specialist shops. Pick after confirming the store runs Shopify |
| 3 | Knipex Cobra 10" (87 01 250) | camelcamelcamel RSS (Amazon) | Also sold at KC Tool → first cross-store comparison |
| 4 | Beelink EQ14, Intel N150, 16GB DDR4 + 500GB SSD + dual 2.5G LAN | Shopify (bee-link.com) + camelcamelcamel (Amazon) | Tests **variant matching**: the store sells several configurations on one product page, and only this exact one counts. Also tests **pre-order** status and ignoring the "compare-at" price ($479 shown beside $389 on Nov 13, 2026) |
| 5 | Teknor Apex Zero-G leader hose, 5/8" × 6 ft (model 4000-6) | Structured data (Zoro, Ace Hardware); Lowe's later | First non-tool, non-Shopify item; tests the generic structured-data fetcher. Lowe's carries it but blocks bots, so it waits for the search/shopping API phase |

**Notes on items 4 and 5:**
- Item 4: stock status needs three states, not two: in stock, out of stock, **pre-order**.
- Item 4: the "compare-at" price is a reference price the store chooses, not a past selling price. Track only the actual selling price.
- Item 5: match on model number 4000-6. Lowe's "with adaptor" listing is the same hose; the adaptor is just a male-to-female fitting, so treat the listings as one item.

Steps:
- [ ] Register an eBay developer account; get a sandbox keyset, request production access (review can take a few days — start early)
- [x] Confirm Freer Tool / Ko-ken USA serve `/products.json` — checked 2026-11-15: `/products.json` is blocked (HTTP 429) on every Shopify store tried, but the per-product `/products/{handle}.js` works on Ko-ken USA and returns SKU, barcode, price, compare-at price and availability. Freer Tool runs Shopify but no product page has been confirmed yet
- [x] Set up a camelcamelcamel watch on item 3 and **inspect what its RSS feed contains** — checked 2026-11-27: product pages are behind a Cloudflare bot challenge and the per-product RSS links are gone, but feeds are not challenged. The account's "Product Alerts" feed (`camelcamelcamel.com/alerts/<private id>.xml`, linked from the Price Watches page) lists every watch at or below its desired price, each with the **current** Amazon price and a link containing the ASIN. Setting a watch's desired price above the Amazon price therefore gives a reading on every check. The feed's address is private: it lives only in the `CAMEL_ALERTS_URL` environment variable (a GitHub Actions secret once checks are scheduled). camelcamelcamel itself refreshes a product's price only every day or few days
- [x] Confirm bee-link.com serves `/products.json` and that the EQ14 variants (RAM/SSD/LAN) are distinguishable in it — checked 2026-11-15 via `/products/beelink-eq14-n150.js`: variants are distinguishable by option values (RAM+SSD, colour, power adapter), pre-order is marked in the variant title, and the compare-at price is a separate field ($479 beside the $389 selling price)
- [x] Confirm Zoro and Ace Hardware product pages expose structured price data to a script — checked 2026-11-15: they do not. Both answer a plain request with a 403 bot challenge, so item 5 is tracked instead through Celebration Hardware, an independent store whose page carries part number 4000-6 and UPC 031724400067 as structured data. Country Boy Hardware also lists 4000-6 but describes a vinyl hose with a different UPC, so it is left out. Lowe's (the listing that names it Zero-G) still waits for the search/shopping API in Phase 4. KC Tool, by contrast, turned out to run Shopify, so item 3 gets its cross-store comparison through the Shopify fetcher
- [ ] Write the four fetchers (eBay, Shopify, camelcamelcamel, structured data); each returns rows in the `prices.csv` format — Shopify (`fetchers/shopify.py`) and structured data (`fetchers/structured.py`) done 2026-11-15, both run by `scripts/check_prices.py`; items 2, 3 (KC Tool side), 4 and 5 are tracked. camelcamelcamel (`fetchers/camel_rss.py`, method `camel_rss`, locator = ASIN) done 2026-11-27; item 3 is tracked on Amazon too. eBay remains
- [ ] Store API keys as GitHub Actions secrets, never in the repo
- [x] Watchlist cards on the dashboard: best landed price, which store, link; plus target and gap to target when a target is set
- [x] Items without a target show a "lowest price seen" marker when the current best price matches the lowest recorded
- [x] Any-color items: track every accepted color by part number and headline the cheapest buyable one
- [x] Cards show the winning color, lowest seen, price change and options; clicking a card opens every current price, stats, a price chart and the full history (`site/detail.js`)

---

## Phase 3 — Automation and history

- [x] Scheduled workflow (~4x/day), with jittered minutes; pass the `CAMEL_ALERTS_URL` secret to the price checker. Written 2026-12-20 as `.github/workflows/check-prices.yml` in the **private data repo**, not this one: it commits prices with the built-in `GITHUB_TOKEN` (no personal token), schedules in private repos are not paused for inactivity, and the secrets sit beside the data. It checks out this repo for the code, runs `check_prices.py`, commits `data/prices.csv` plus `data/last_check.log`, then POSTs the Workers Builds deploy hook (secret `CLOUDFLARE_DEPLOY_HOOK`; Deploy Hooks exist for Workers since April 2026) so the dashboard rebuilds with the new data. Verified 2026-12-20: a manual run recorded all 19 listings from GitHub's runners (no store blocked them) and the deploy hook rebuilt the dashboard. Changed 2026-12-21 to every 3 hours, because GitHub started the 4x/day runs up to 2 hours late and skipped one; a Cloudflare cron trigger calling `workflow_dispatch` would be punctual but needs a long-lived GitHub token stored in Cloudflare, not worth it while prices change over days. Each log starts with its run time so every run's log is committed
- [ ] Highlight items at or below target on the dashboard (no alerts sent)
- [x] Price history chart per item (in the item detail view)
- [x] Keep the scheduled workflow from being auto-disabled (public repos pause schedules after 60 days without activity): avoided by running it from the private data repo

## Phase 4 — More sources

- [ ] Run the "verify" stores in the registry through a Shopify / structured-data checker; update `check_method`
- [x] Walmart via camelmart.com (camelcamelcamel's Walmart tracker, launched 2026), done 2026-11-27. Like camelcamelcamel, its site is behind a bot challenge but its feeds answer scripts. It shares camelcamelcamel's login and alerts ID (only the host differs), so `fetchers/camel_rss.py` derives its feed from `CAMEL_ALERTS_URL`; no second secret. Its entries have the same layout, with the Walmart item number in the camelmart product link; a Walmart listing's locator is that number
- [ ] Structured-data (schema.org) generic fetcher
- [ ] Home Depot / Lowe's via a search or shopping API (Brave Search API, ~$5 per 1,000 searches with $5/month credit, is a candidate)
- [ ] Optional paid Amazon current-price source if RSS proves too limited (Bright Data free tier: 5,000 records/month)

## Front end: Svelte

Decided 2026-12-22: move the page to Svelte 5 for components, animations and live-reload development. Moved one section at a time, so the page keeps working throughout.

Plain Svelte + Vite rather than SvelteKit. The page's security policy (`site/public/_headers`) runs only script files from the site itself, never inline scripts, so text from stores, news feeds or ESPN can never run as code even if a bug let it into the page as HTML. SvelteKit starts with an inline script; it can work under such a policy (`kit.csp` in hash mode), but the hash would have to be kept in step between the page and `_headers` on every build, for routing and server rendering a one-page site does not use. Worth revisiting if the site grows to several pages.

Layout: `site/index.html` is the page; `site/src/` holds what Vite bundles (`main.js` mounts the Svelte components, `style.css`); `site/public/` is copied unchanged (`_headers`, the plain scripts not yet moved, the generated JSON). The Cloudflare build command is unchanged: `scripts/build.py` writes the JSON, then runs `npm run build` (Cloudflare installs the npm packages first, from `package-lock.json`, with the Node version in `.node-version`).

Svelte rules for the security policy: no static `style="…"` attributes in templates (`style:` directives are fine), and transitions are fine (Svelte 5 runs them as Web Animations; checked 2026-12-22 under the real policy).

- [x] Step 0: Node 26 LTS on the PC (Vite 8 needs 20.19+)
- [x] Step 1: Svelte + Vite with no visible change (done 2026-12-22; every element's computed style matched before and after, phone and desktop)
- [x] Step 2: all of sports (local teams, NFL section, game view), since they share one data feed (`/api/sports`, one timer) and the game view opens from both. Then decide on Tailwind and new themes
  - [x] 2a: straight port, no visible change (done 2026-12-23: `site/src/sports/`, `site/src/game/` (now `site/src/view/`), shared state in `site/src/lib/sports.svelte.js` and `gameView.svelte.js` (now `sportsView.svelte.js`)). Checked with fixed test data covering live, upcoming and final games, possession, red zone, a failed team and the game view live, final, pre-game and failing: every element's style, text and attributes matched, and opening, live refresh, Escape, back button, outside click, focus return and saved links behaved the same
  - [x] 2b: NFL week view and compact local sports (done 2026-12-24). The NFL section follows the NFL week instead of the day: games today (or still live) are cards, later games a "Coming up" table, earlier games a "Final" table with scores; ESPN's default scoreboard already returns the whole week (`getWeekGames` in `worker/espn.js`; sorting in `site/src/lib/week.js`, with the same 4 AM day rollover as the Worker). Games animate between table and cards (Svelte crossfade keyed by game id, `site/src/lib/motion.js`), and a new score briefly pops. The news ticker always sits at the bottom: it scrolls at a steady speed, pauses under the mouse or keyboard focus, can be dragged, and stands still for people who turn off motion. Local sports shrinks to a few lines per team. Out-of-season team news sits under the team on one line (so every team takes the same three lines; a long headline ends in "…", the mouse shows it in full), one of its 6 newest headlines at a time, fading to the next every 6 seconds (holds still under the mouse or keyboard focus, a "1/3 ›" button steps through, no automatic change with reduced motion; `site/src/sports/NewsRotator.svelte`); the ticker carries league news only, at 60 px/s. (Merging team news into the ticker was tried behind a temporary switch and dropped on 2026-12-24: it saved almost no space, and other sports' headlines looked out of place in the NFL section.)
  - [x] 2c: betting lines (done 2026-12-24). DraftKings' spread and over/under in the "Coming up" table, on pre-game cards and on a local team's "Next" line; after the game, who covered and over or under, in the "Final" table and on final cards. The game view has a "Betting line" section: spread, over/under, moneyline, where each opened, and the result. Upcoming games take the line from the scoreboard at no extra cost; ESPN drops it there once a game ends, so the Worker fetches each finished game's closing line once from ESPN's small per-game odds file (about 10 KB, against 650 KB for the game summary) and keeps it for a week (`lasting` in `worker/index.js`). ESPN also lists DraftKings' in-game odds, first; those are skipped, as after a game they hold the last in-game numbers. No betting links. Parsing in `worker/espn.js` (`lineOf`), wording in `site/src/lib/lines.js`
  - [x] 2d: team view (done 2026-12-24). Tapping a team name (on a local team card, in the game view, or in a division table) opens the team in full at `#team/<league>/<abbr>`: record and standing, home, away and in-division records, streak and last 10 where the league has them, playoff status; the games coming up and the results (whole season for football; the nearest 10 each way for hockey and baseball), each opening the game; the division table, the team's own row highlighted, with ESPN's clinch codes explained underneath; and 6 headlines. Games and teams share one dialog (`site/src/view/SportsDialog.svelte`, state in `site/src/lib/sportsView.svelte.js`): each step from team to game to team adds a history entry, the back button steps back along the trail, and Close, Escape or a click outside leaves it all at once. New Worker route `/api/team` (`getTeamSchedule` and `getStandings` in `worker/espn.js`); standings are shared by every team in a league and kept 30 minutes. The answer is 8–43 KB, though ESPN's full-season schedule files are larger (1.5 MB for hockey and baseball)
  - [x] Open tabs update themselves (done 2026-12-25; `site/src/lib/update.js`). A tab only fetched new data, so it kept running the code it was opened with. Now every 5 minutes, and when someone comes back to it, a tab compares its version with `version.json` and reloads if they differ, but only after a minute without a tap, key, scroll or mouse movement (ten with a game, team or item open; the reload opens it again). The version is a fingerprint of the page's code (`pageVersion` in `vite.config.js`), so the rebuilds for new prices don't count. A tab tries each version at most once an hour, so a stale copy cannot make it reload in a loop
  - [x] 2e: standings and playoff picture (done 2026-12-27): tabs in the NFL section, Games | Standings | Playoffs, with the ticker below on every tab. (A full view at `#standings/nfl`, in the same dialog as games and teams, was built alongside for comparison; the owner chose the tabs and it was removed.) Components in `site/src/standings/`, data in `site/src/lib/standings.svelte.js`: eight division tables (the team view's table, now shared, with the local teams highlighted), and per conference the bye, the three first-round games, the teams in the hunt with how far back they are, and those out. ESPN's seeds already carry the tiebreakers; `site/src/lib/playoffs.js` only applies the NFL's format (seven seeds, one bye), so other leagues get divisions but no picture. New Worker route `/api/standings`, kept 15 minutes and shared with the team view
  - [x] 2f: game view extras (done 2026-12-27). Before a game: the AP preview (headline, first lines, link) and both teams' injury reports. During and after: the player box score, one team at a time in tabs (the local team first), at the very end because it is the longest part. After the final: the recap and up to 6 video links, the highlights reel first. All of it comes with ESPN's game summary, which was already being fetched, except injuries: the summary lists only 5 per team, so the Worker asks for each team's own list, before a game only, and keeps it 15 minutes. That list holds ESPN's latest 25 updates, many of them players cleared to play (left out); in football, players long on injured reserve drop off it, and the view says so. Players held out by the coach get one line, apart from the injured. ESPN has no videos for some games and removes them after some days. Which box score columns each sport shows is one table in `worker/espn.js` (`BOX_SCORE`); hockey's shots are ESPN's "S" (its "SOG" is shootout goals). A finished game refreshes every 10 minutes for 12 hours, then hourly, so the recap appears soon after it is written. The tab row is a shared component now (`site/src/sports/Tabs.svelte`)
- [ ] Step 3: header cards (clock, weather, calendar, price status)
- [ ] Step 4: watchlist and item view. Idea: a swipeable "Highlights" row (CSS scroll snap) of items that dropped, are at target or close to it, above the full list as a compact grid, rather than a carousel that hides most items
- [ ] Step 5: remove the plain scripts

## Phase 5 — Comparison search (later)

On-demand research: enter a query (e.g. "3/8 drive ratchet, include Japanese brands"), get a spec + price table across brands and stores, with a "watch this" button that adds the item to the watchlist.

---

## Open questions

None right now. Next step: the placeholder deploy through Cloudflare Workers + Access.
