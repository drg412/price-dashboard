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

  refreshPrices();
  every(PRICES_REFRESH_MS, refreshPrices);
}

main();
