"use strict";

// Used when config.json is absent (a build without the private data repo).
// The real location is written into config.json at build time and is never
// stored in this repository.
const DEFAULT_CONFIG = {
  location: {
    name: "Pittsburgh, PA",
    latitude: 40.44,
    longitude: -80.0,
    timezone: "America/New_York",
  },
};

const WEATHER_REFRESH_MS = 15 * 60 * 1000;
const PRICES_REFRESH_MS = 5 * 60 * 1000;

// WMO weather interpretation codes, as returned by Open-Meteo.
const WEATHER_CODES = {
  0: "Clear",
  1: "Mostly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Freezing fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Heavy drizzle",
  56: "Freezing drizzle",
  57: "Freezing drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Freezing rain",
  67: "Freezing rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Light showers",
  81: "Showers",
  82: "Heavy showers",
  85: "Snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with hail",
  99: "Thunderstorm with hail",
};

const $ = (id) => document.getElementById(id);

function setText(id, text) {
  $(id).textContent = text;
}

async function loadJson(path) {
  try {
    const response = await fetch(path, { cache: "no-cache" });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

async function loadConfig() {
  const loaded = await loadJson("config.json");
  const location = { ...DEFAULT_CONFIG.location, ...(loaded && loaded.location) };
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: location.timezone });
  } catch {
    location.timezone = DEFAULT_CONFIG.location.timezone;
  }
  return { location };
}

/* ---------- Clock and calendar ---------- */

// Today's date in the configured timezone, independent of the device's own.
function todayIn(timezone, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

function renderCalendar(today) {
  const { year, month, day } = today;
  const first = new Date(Date.UTC(year, month - 1, 1));
  const leading = first.getUTCDay(); // weeks start on Sunday
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cellCount = Math.ceil((leading + daysInMonth) / 7) * 7;

  setText(
    "calendar-title",
    new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      month: "long",
      year: "numeric",
    }).format(first),
  );

  const body = $("calendar-body");
  body.replaceChildren();
  let row;
  for (let i = 0; i < cellCount; i++) {
    if (i % 7 === 0) {
      row = body.insertRow();
    }
    // Date.UTC rolls day numbers below 1 or past the month's end into the
    // neighbouring months, which gives the dimmed leading and trailing days.
    const date = new Date(Date.UTC(year, month - 1, 1 - leading + i));
    const cell = row.insertCell();
    const label = document.createElement("span");
    label.textContent = date.getUTCDate();
    cell.append(label);
    if (date.getUTCMonth() !== month - 1) {
      cell.className = "other";
    } else if (date.getUTCDate() === day) {
      cell.className = "today";
      cell.setAttribute("aria-current", "date");
    }
  }
}

function startClock(timezone) {
  const timeFormat = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
  const dateFormat = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const zoneFormat = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    timeZoneName: "short",
  });

  let shownDay = "";

  function tick() {
    const now = new Date();
    const parts = Object.fromEntries(
      timeFormat.formatToParts(now).map((p) => [p.type, p.value]),
    );
    setText("clock-time", `${parts.hour}:${parts.minute}`);
    setText("clock-seconds", `:${parts.second}`);
    setText("clock-period", parts.dayPeriod || "");

    // Redraw the date and calendar only when the day changes, so a page left
    // open past midnight rolls over by itself.
    const today = todayIn(timezone, now);
    const key = `${today.year}-${today.month}-${today.day}`;
    if (key !== shownDay) {
      shownDay = key;
      setText("clock-date", dateFormat.format(now));
      setText(
        "clock-zone",
        zoneFormat.formatToParts(now).find((p) => p.type === "timeZoneName").value,
      );
      renderCalendar(today);
    }

    setTimeout(tick, 1000 - (Date.now() % 1000));
  }

  tick();
}

/* ---------- Weather (Open-Meteo: no key needed) ---------- */

// Open-Meteo returns local times like "2026-11-15T07:05" in the requested zone.
function clockTime(isoLocal) {
  const match = /T(\d{2}):(\d{2})/.exec(isoLocal || "");
  if (!match) {
    return "–";
  }
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? "AM" : "PM"}`;
}

const degrees = (value) => (Number.isFinite(value) ? `${Math.round(value)}°` : "–");

async function refreshWeather(location) {
  const query = new URLSearchParams({
    latitude: location.latitude,
    longitude: location.longitude,
    current: "temperature_2m,apparent_temperature,weather_code",
    daily:
      "temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset",
    temperature_unit: "fahrenheit",
    timezone: location.timezone,
    forecast_days: "1",
  });

  let data;
  try {
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    data = await response.json();
  } catch {
    // Keep whatever is on screen; say so only if nothing has loaded yet.
    if ($("weather-temp").textContent === "–") {
      setText("weather-conditions", "Weather unavailable");
    }
    setText("weather-updated", "Could not update; will retry");
    return;
  }

  const current = data.current || {};
  const daily = data.daily || {};
  const first = (list) => (Array.isArray(list) ? list[0] : undefined);

  setText(
    "weather-temp",
    Number.isFinite(current.temperature_2m) ? Math.round(current.temperature_2m) : "–",
  );
  setText("weather-conditions", WEATHER_CODES[current.weather_code] || "–");
  setText(
    "weather-range",
    `${degrees(first(daily.temperature_2m_max))} / ${degrees(first(daily.temperature_2m_min))}`,
  );
  setText("weather-feels", degrees(current.apparent_temperature));
  const precip = first(daily.precipitation_probability_max);
  setText("weather-precip", Number.isFinite(precip) ? `${precip}%` : "–");
  setText(
    "weather-sun",
    `${clockTime(first(daily.sunrise))} / ${clockTime(first(daily.sunset))}`,
  );
  setText("weather-updated", `Updated ${clockTime(current.time)}`);
}

/* ---------- Price status (data.json, written by the build) ---------- */

function timeAgo(isoTime) {
  const then = Date.parse(isoTime);
  if (!Number.isFinite(then)) {
    return "Never";
  }
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 1) {
    return "Just now";
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 48) {
    return `${hours} h ago`;
  }
  return `${Math.round(hours / 24)} days ago`;
}

async function refreshPrices() {
  const data = await loadJson("data.json");
  const tracked = data && Number.isFinite(data.items_tracked) ? data.items_tracked : 0;
  const atTarget =
    data && Number.isFinite(data.items_at_target) ? data.items_at_target : 0;

  const big = $("prices-target");
  big.textContent = atTarget;
  big.classList.toggle("at-target", atTarget > 0);
  setText(
    "prices-target-label",
    atTarget === 1 ? "item at or below target" : "items at or below target",
  );
  setText("prices-tracked", tracked);
  setText(
    "prices-checked",
    data && data.last_checked ? timeAgo(data.last_checked) : "Never",
  );
  renderWatchlist(data && Array.isArray(data.items) ? data.items : []);
}

/* ---------- Watchlist cards ---------- */

const STOCK_LABELS = {
  in_stock: "In stock",
  out_of_stock: "Out of stock",
  preorder: "Pre-order",
  unknown: "Stock unknown",
};

function dollars(amount, currency) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

function storeLink(offer) {
  const link = element("a", "", offer.store);
  if (typeof offer.url === "string" && offer.url.startsWith("https://")) {
    link.href = offer.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  return link;
}

function stockBadge(offer) {
  return element(
    "span",
    `stock stock-${offer.stock_status}`,
    STOCK_LABELS[offer.stock_status] || STOCK_LABELS.unknown,
  );
}

// Which version the headline price is for: "Silver", "Black, Red", "9 colors".
function choiceLabel(item) {
  const versions = item.best_versions;
  if (versions.length === 0) {
    return "";
  }
  return versions.length <= 3
    ? versions.join(", ")
    : `All ${versions.length} colors at this price`;
}

function versionCount(item) {
  return new Set(item.options.map((option) => option.version || option.part)).size;
}

function itemFacts(item, currency) {
  const facts = element("dl", "item-facts");
  const add = (label, value) => {
    facts.append(element("dt", "", label), element("dd", "", value));
  };
  add("Lowest seen", item.lowest_seen ? dollars(item.lowest_seen.landed, currency) : "–");
  add("Price change", changeLabel(item.change, currency));
  const colors = versionCount(item);
  const stores = item.offers.length;
  add(
    "Options",
    [colors > 1 ? `${colors} colors` : "", `${stores} ${stores === 1 ? "store" : "stores"}`]
      .filter(Boolean)
      .join(" · "),
  );
  return facts;
}

function renderItem(item) {
  const card = element("article", item.at_target ? "card item at-target" : "card item");
  // The title is the real button; CSS stretches its click area over the card.
  const title = element("h3");
  const open = element("button", "item-open", item.name);
  open.type = "button";
  open.dataset.itemId = item.id;
  open.setAttribute("aria-haspopup", "dialog");
  open.addEventListener("click", () => openItem(item.id));
  title.append(open);
  card.append(
    title,
    element("p", "item-meta", [item.brand, item.mpn].filter(Boolean).join(" · ")),
  );

  const best = item.offers[0];
  if (!best) {
    card.append(element("p", "muted", "No price recorded yet."));
    return card;
  }

  // The headline figure is landed cost: price plus shipping where known.
  const price = element("p", "item-price", dollars(best.landed, best.currency));
  price.append(
    element("span", "item-price-note", best.shipping === null ? "+ shipping" : "delivered"),
  );
  card.append(price);
  const choice = choiceLabel(item);
  if (choice) {
    card.append(element("p", "item-version", choice));
  }
  const where = element("p", "item-store");
  where.append(storeLink(best), " ", stockBadge(best));
  card.append(where, itemFacts(item, best.currency));

  if (item.target_price !== null) {
    const gap = best.landed - item.target_price;
    const line = element("p", item.at_target ? "item-note good" : "item-note");
    line.textContent = item.at_target
      ? `At or below target of ${dollars(item.target_price, best.currency)}`
      : `Target ${dollars(item.target_price, best.currency)} · ${dollars(gap, best.currency)} above`;
    card.append(line);
  } else if (item.is_lowest) {
    card.append(element("p", "item-note good", "Lowest price seen"));
  }

  if (item.offers.length > 1) {
    const others = element("ul", "item-offers");
    for (const offer of item.offers.slice(1)) {
      const row = element("li");
      const left = element("span");
      left.append(storeLink(offer), " ", stockBadge(offer));
      row.append(left, element("span", "", dollars(offer.landed, offer.currency)));
      others.append(row);
    }
    card.append(others);
  }

  const foot = element("p", "item-checked");
  foot.append(
    element("span", "", `Checked ${timeAgo(best.observed_at).toLowerCase()}`),
    element("span", "item-more", "Details →"),
  );
  card.append(foot);
  return card;
}

function renderWatchlist(items) {
  const container = $("watchlist-items");
  showItems(items);
  if (items.length === 0) {
    container.replaceChildren(element("p", "muted", "No items on the watchlist yet."));
    return;
  }
  container.replaceChildren(...items.map(renderItem));
}

/* ---------- Sports (/api/sports, served by the Worker) ---------- */

// Headlines come from outside feeds: show them as text, and only link to
// https addresses.
function newsLink(item) {
  const link = element("a", "", item.headline);
  if (typeof item.url === "string" && item.url.startsWith("https://")) {
    link.href = item.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  return link;
}

function newsList(items) {
  const list = element("ul", "news");
  for (const item of items) {
    const entry = element("li");
    const meta = [item.source, item.published ? timeAgo(item.published) : ""]
      .filter(Boolean)
      .join(" · ");
    entry.append(newsLink(item), element("span", "news-meta", meta));
    list.append(entry);
  }
  return list;
}

// A strip of headlines that scrolls sideways. The headlines are repeated once
// so the loop has no gap; the copy is hidden from screen readers and the
// keyboard.
function newsTicker(items) {
  const ticker = element("div", "ticker");
  const track = element("div", "ticker-track");
  let characters = 0;
  for (const copy of [0, 1]) {
    const group = element("div", "ticker-group");
    if (copy === 1) {
      group.setAttribute("aria-hidden", "true");
    }
    for (const item of items) {
      const link = newsLink(item);
      if (copy === 1) {
        link.tabIndex = -1;
      } else {
        characters += item.headline.length + 4;
      }
      group.append(link);
    }
    track.append(group);
  }
  // Constant reading speed whatever the number of headlines.
  track.style.animationDuration = `${Math.max(30, Math.round(characters / 6))}s`;
  ticker.append(track);
  return ticker;
}

// A football after the name of the team that has the ball.
function ballMark() {
  const ball = element("span", "ball", "🏈");
  ball.setAttribute("role", "img");
  ball.setAttribute("aria-label", "has the ball");
  ball.title = "Has the ball";
  return ball;
}

// "2nd & 1 at DET 20", highlighted inside the red zone.
function downLine(situation, className, tag = "p") {
  const line = element(
    tag,
    situation.redZone ? `${className} red-zone` : className,
    situation.downDistance,
  );
  if (situation.redZone) {
    line.title = "Red zone";
  }
  return line;
}

// One game in the league section. A tap opens the game in full (game.js).
function renderGame(game, timezone, league) {
  const tile = game.id ? gameButton(league, game.id, "game") : element("div", "game");
  if (game.id) {
    tile.setAttribute("aria-label", `${game.away.abbr} at ${game.home.abbr}: open game details`);
  }
  const situation = game.state === "in" ? game.situation : null;
  for (const side of [game.away, game.home]) {
    const hasBall = situation?.possession === side.abbr;
    const row = element(
      "span",
      ["game-row", side.winner && "winner", hasBall && "has-ball"].filter(Boolean).join(" "),
    );
    const name = element("span", "", side.abbr);
    if (hasBall) {
      name.append(" ", ballMark());
    }
    row.append(name, element("span", "", game.state === "pre" ? "" : (side.score ?? "–")));
    tile.append(row);
  }
  if (situation?.downDistance) {
    tile.append(downLine(situation, "game-down", "span"));
  }
  const status = element("span", "game-status");
  if (game.state === "in") {
    status.append(element("span", "live-badge", "Live"), ` ${game.detail}`);
  } else if (game.state === "pre") {
    status.textContent = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(game.date));
    if (game.broadcast) {
      status.append(element("span", "game-tv", game.broadcast));
    }
  } else {
    status.textContent = game.detail || "Final";
  }
  tile.append(status);
  return tile;
}

function renderLeague(featured, timezone) {
  const section = $("league");
  const body = $("league-body");
  // Leave the section alone when nothing changed, so a refresh does not
  // restart the ticker from the beginning.
  const signature = JSON.stringify(featured ?? null);
  if (signature === renderLeague.shown) {
    return;
  }
  renderLeague.shown = signature;
  if (!featured) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  if (featured.games.length > 0) {
    setText("league-title", `${featured.league} today`);
    const games = element("div", "games");
    games.append(
      ...featured.games.map((game) => renderGame(game, timezone, featured.league)),
    );
    body.replaceChildren(games);
  } else if (featured.news.length > 0) {
    setText("league-title", `${featured.league} news`);
    body.replaceChildren(newsTicker(featured.news));
  } else {
    setText("league-title", featured.league);
    body.replaceChildren(element("p", "muted", "Nothing available right now."));
  }
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

// "Today 8:20 PM", "Thu, Nov 19, 7:00 PM", or just the date when the start
// time is not yet known.
function gameTime(game, timezone) {
  const when = new Date(game.date);
  const sameDay = (a, b) => a.year === b.year && a.month === b.month && a.day === b.day;
  const isToday = sameDay(todayIn(timezone, when), todayIn(timezone));
  const day = isToday
    ? "Today"
    : new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        weekday: "short",
        month: "short",
        day: "numeric",
      }).format(when);
  if (!game.timeValid) {
    return day;
  }
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
  }).format(when);
  return isToday ? `${day} ${time}` : `${day}, ${time}`;
}

const versus = (game) => `${game.home ? "vs" : "at"} ${game.opponent}`;

function detailsButton(league, id) {
  const button = gameButton(league, id, "link-button");
  button.textContent = "Game details →";
  return button;
}
const scoreLine = (game) => `${game.teamScore ?? "–"}–${game.opponentScore ?? "–"}`;

function renderTeam(team, timezone) {
  const block = element("div", "team");
  const head = element("p");
  head.append(element("span", "team-name", team.name));

  if (team.error) {
    head.append(element("span", "team-meta", team.league));
    block.append(head, element("p", "team-sub", "Scores unavailable"));
    return block;
  }

  const meta = [team.league, team.offseason ? "Off-season" : team.record].filter(Boolean);
  head.append(element("span", "team-meta", meta.join(" · ")));
  block.append(head);

  if (team.live) {
    head.append(element("span", "live-badge", "Live"));
    block.append(
      element("p", "team-main", `${scoreLine(team.live)} ${versus(team.live)}`),
      element("p", "team-sub", team.live.detail),
    );
    const situation = team.live.situation;
    if (situation?.possession) {
      const ball = element("p", "team-sub");
      ball.append(ballMark(), ` ${situation.possession} ball`);
      block.append(ball);
    }
    if (situation?.downDistance) {
      block.append(downLine(situation, "team-down"));
    }
    if (team.live.id) {
      block.append(detailsButton(team.league, team.live.id));
    }
    return block;
  }

  if (team.last && !team.offseason) {
    const { teamScore, opponentScore } = team.last;
    const line = element("p", "team-main");
    if (teamScore !== null && opponentScore !== null) {
      const won = teamScore > opponentScore;
      const letter = won ? "W" : teamScore < opponentScore ? "L" : "T";
      line.append(element("span", won ? "win" : "", letter), " ");
    }
    const date = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      month: "short",
      day: "numeric",
    }).format(new Date(team.last.date));
    line.append(`${scoreLine(team.last)} ${versus(team.last)}`);
    const sub = element("p", "team-sub", `Last game, ${date}`);
    if (team.last.id) {
      sub.append(" · ", detailsButton(team.league, team.last.id));
    }
    block.append(line, sub);
  }

  block.append(
    element(
      "p",
      "team-sub",
      team.next
        ? `Next: ${gameTime(team.next, timezone)} ${versus(team.next)}`
        : "No upcoming game scheduled",
    ),
  );
  if (Array.isArray(team.news) && team.news.length > 0) {
    block.append(newsList(team.news));
  }
  return block;
}

function startSports(timezone) {
  const container = $("sports-teams");
  let lastRun = 0;
  let waitMs = 5 * 60 * 1000;
  let timer;

  async function refresh() {
    clearTimeout(timer);
    lastRun = Date.now();
    const data = await loadJson("api/sports");
    if (data && Array.isArray(data.teams)) {
      container.replaceChildren(...data.teams.map((team) => renderTeam(team, timezone)));
      if (data.teams.length === 0) {
        container.append(element("p", "muted", "No teams configured."));
      }
      renderLeague(data.featured, timezone);
      // The Worker says how soon to ask again: a minute during games,
      // up to half an hour on quiet days.
      const seconds = Number(data.refresh_seconds);
      waitMs = Math.min(Math.max(Number.isFinite(seconds) ? seconds : 300, 60), 1800) * 1000;
    } else if (!container.querySelector(".team")) {
      container.replaceChildren(element("p", "muted", "Sports unavailable."));
    }
    timer = setTimeout(refresh, waitMs);
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - lastRun > waitMs) {
      refresh();
    }
  });
  refresh();
}

/* ---------- Start ---------- */

function every(milliseconds, task) {
  let lastRun = Date.now();
  const run = () => {
    lastRun = Date.now();
    task();
  };
  setInterval(run, milliseconds);
  // Phones pause timers in background tabs; catch up when the page returns.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - lastRun > milliseconds) {
      run();
    }
  });
}

async function main() {
  const config = await loadConfig();
  setText("location-name", config.location.name);
  startClock(config.location.timezone);

  refreshWeather(config.location);
  every(WEATHER_REFRESH_MS, () => refreshWeather(config.location));

  setupDetail(config.location.timezone);
  setupGames(config.location.timezone);
  refreshPrices();
  every(PRICES_REFRESH_MS, refreshPrices);

  startSports(config.location.timezone);
}

main();
