// The Worker runs only for requests that match no file in the built site
// (dist/, built from site/). It serves
// /api/sports, /api/game, /api/team and /api/standings; everything else falls
// through to the static site's 404.
//
// /api/game?league=nfl&id=401873138 answers with one game in full (see
// getGameDetail in espn.js) plus refresh_seconds: 15 while it is live, and
// before the game injuries: { away, home } (see getTeamInjuries), else null.
//
// /api/team?league=nfl&team=pit answers with one team's season, division
// standings and headlines (see team() below).
//
// /api/standings?league=nfl answers with every division, each ranked, with
// playoff seeds and clinch codes (see getStandings in espn.js).
//
// /api/sports answers with:
//   {
//     updated, refresh_seconds,
//     teams: [...],     // local teams: scores in season, news out of season
//     featured: {       // one league: the week's (or day's) games, plus news
//       league: "NFL", week: "Week 16" | null, games: [...], news: [...]
//     } | null          // each game carries its betting line (espn.js lineOf)
//   The page sorts the games into today's cards, upcoming and final itself,
//   by its own clock, so they move at the right time between refreshes.
//   }

import {
  getDayGames,
  getGameDetail,
  getGameLine,
  getLeagueNews,
  getStandings,
  getTeam,
  getTeamInjuries,
  getTeamSchedule,
  getWeekGames,
  isSupportedLeague,
} from "./espn.js";
import { getTeamNews } from "./news.js";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const MAX_TEAMS = 8;
const NEWS_TTL = 15 * MINUTE;
const LINE_TTL = 7 * 24 * HOUR; // a finished game's closing line never changes
const NO_LINE_TTL = HOUR; // ESPN had none; ask again later
const TEAM_NEWS_COUNT = 6; // headlines taking turns for an out-of-season team
const STANDINGS_TTL = 15 * MINUTE;
const INJURIES_TTL = 15 * MINUTE;
const DEFAULT_TIMEZONE = "America/New_York";

// Best-effort cache inside this Worker instance. Cloudflare may run several
// instances and discard any of them, so the shared Cache API is used as well.
const memory = new Map();

// News changes slowly, so it keeps its own longer-lived entries; scores can
// then refresh every minute during a game without re-fetching headlines.
async function remember(key, ttl, load) {
  const hit = memory.get(key);
  if (hit && hit.expires > Date.now()) {
    return hit.body;
  }
  try {
    const body = await load();
    memory.set(key, { body, expires: Date.now() + ttl });
    return body;
  } catch (error) {
    if (hit) {
      return hit.body; // stale beats nothing
    }
    throw error;
  }
}

// For values that hardly ever change (a finished game's line): kept in this
// instance and in Cloudflare's cache for this data center, so a fresh
// instance needn't ask ESPN again. ttlOf(value) gives the lifetime in ms.
async function lasting(key, ctx, ttlOf, load) {
  const hit = memory.get(key);
  if (hit && hit.expires > Date.now()) {
    return hit.body;
  }
  const edgeCache = typeof caches === "undefined" ? null : caches.default;
  const cacheKey = `https://sports.cache.invalid/${encodeURIComponent(key)}`;
  if (edgeCache) {
    const stored = await edgeCache.match(cacheKey);
    if (stored) {
      const { value, expires } = await stored.json();
      if (expires > Date.now()) {
        memory.set(key, { body: value, expires });
        return value;
      }
    }
  }
  const value = await load();
  const ttl = ttlOf(value);
  const expires = Date.now() + ttl;
  memory.set(key, { body: value, expires });
  if (edgeCache && ctx) {
    const stored = new Response(JSON.stringify({ value, expires }), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": `public, max-age=${Math.round(ttl / 1000)}`,
      },
    });
    ctx.waitUntil(edgeCache.put(cacheKey, stored));
  }
  return value;
}

function parseTeams(setting) {
  return String(setting ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase().split(":"))
    .filter(
      ([league, abbr, ...rest]) =>
        rest.length === 0 && isSupportedLeague(league) && /^[a-z]{2,4}$/.test(abbr ?? ""),
    )
    .slice(0, MAX_TEAMS)
    .map(([league, abbr]) => ({ league, abbr, key: `${league}:${abbr}` }));
}

// The sports "day" as YYYYMMDD in the configured timezone. It rolls over at
// 4 AM instead of midnight so a late game stays on screen until it ends.
function sportsDay(timezone, now) {
  const format = (zone) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(now - 4 * HOUR));
  let day;
  try {
    day = format(timezone);
  } catch {
    day = format(DEFAULT_TIMEZONE);
  }
  return day.replaceAll("-", "");
}

async function localTeam({ league, abbr }, now) {
  const team = await getTeam(league, abbr, now);
  team.news = [];
  if (team.offseason) {
    // Team news first; if that feed fails, fall back to league news.
    try {
      team.news = await remember(`team-news:${team.key}`, NEWS_TTL, () =>
        getTeamNews(team.fullName ?? team.name, TEAM_NEWS_COUNT),
      );
    } catch {
      try {
        team.news = await remember(`league-news:${league}`, NEWS_TTL, () =>
          getLeagueNews(league),
        ).then((items) => items.slice(0, TEAM_NEWS_COUNT));
      } catch {
        // Show the team without news.
      }
    }
  }
  delete team.fullName;
  return team;
}

// Leagues played in weeks show the whole week; the others show the day.
const WEEKLY_LEAGUES = new Set(["nfl"]);

// ESPN's scoreboard drops a game's line once it is over, so finished games
// fetch their closing line, once (it never changes).
async function addClosingLines(league, games, ctx) {
  await Promise.all(
    games
      .filter((game) => game.state === "post" && !game.line && game.id)
      .map(async (game) => {
        try {
          game.line = await lasting(
            `line|${league}|${game.id}`,
            ctx,
            (line) => (line ? LINE_TTL : NO_LINE_TTL),
            () => getGameLine(league, game.id, game.away.abbr, game.home.abbr),
          );
        } catch {
          // Shown without a line.
        }
      }),
  );
}

async function featuredLeague(league, timezone, now, ctx) {
  if (!isSupportedLeague(league)) {
    return null;
  }
  const featured = { league: league.toUpperCase(), week: null, games: [], news: [] };
  const [schedule, news] = await Promise.allSettled([
    WEEKLY_LEAGUES.has(league)
      ? getWeekGames(league)
      : getDayGames(league, sportsDay(timezone, now)).then((games) => ({ label: null, games })),
    remember(`league-news:${league}`, NEWS_TTL, () => getLeagueNews(league)),
  ]);
  if (schedule.status === "fulfilled") {
    featured.week = schedule.value.label;
    featured.games = schedule.value.games;
    await addClosingLines(league, featured.games, ctx);
  } else {
    featured.error = true;
  }
  if (news.status === "fulfilled") {
    featured.news = news.value;
  }
  return featured;
}

// How long the answer stays fresh: a minute while a game is on or about to
// start, five minutes when one starts within hours, otherwise fifteen (the
// news interval).
function refreshSeconds(teams, featured, now) {
  let seconds = 15 * 60;
  const soon = (date) => Date.parse(date) - now < 30 * MINUTE;

  for (const team of teams) {
    if (team.error) {
      seconds = Math.min(seconds, 5 * 60);
      continue;
    }
    const untilNext = team.next ? Date.parse(team.next.date) - now : Infinity;
    const sinceLast = team.last ? now - Date.parse(team.last.date) : Infinity;
    if (team.live || untilNext < 30 * MINUTE) {
      seconds = Math.min(seconds, 60);
    } else if (untilNext < 12 * HOUR || sinceLast < 8 * HOUR) {
      seconds = Math.min(seconds, 5 * 60);
    }
  }

  for (const game of featured?.games ?? []) {
    if (game.state === "in" || (game.state === "pre" && soon(game.date))) {
      seconds = Math.min(seconds, 60);
    } else if (game.state === "pre" && Date.parse(game.date) - now < 12 * HOUR) {
      seconds = Math.min(seconds, 5 * 60);
    }
  }
  if (featured?.error) {
    seconds = Math.min(seconds, 5 * 60);
  }
  return seconds;
}

async function build(teams, env, ctx, previous) {
  const now = Date.now();
  const [featured, ...results] = await Promise.all([
    featuredLeague(
      String(env.FEATURED_LEAGUE ?? "").trim().toLowerCase(),
      env.TIMEZONE || DEFAULT_TIMEZONE,
      now,
      ctx,
    ),
    ...teams.map((team) =>
      localTeam(team, now).catch(() => {
        // Keep showing the last good answer for a team whose lookup failed.
        const stale = previous?.teams.find((t) => t.key === team.key && !t.error);
        return (
          stale ?? {
            key: team.key,
            league: team.league.toUpperCase(),
            name: team.abbr.toUpperCase(),
            error: true,
          }
        );
      }),
    ),
  ]);
  return {
    updated: new Date(now).toISOString(),
    refresh_seconds: refreshSeconds(results, featured, now),
    teams: results,
    featured,
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function sports(env, ctx) {
  const teams = parseTeams(env.TEAMS);
  const id = [
    "v6", // bump when the answer's shape changes, so old cached answers are skipped
    teams.map((t) => t.key).join(","),
    env.FEATURED_LEAGUE ?? "",
    env.TIMEZONE ?? "",
  ].join("|");

  const cached = memory.get(id);
  if (cached && cached.expires > Date.now()) {
    return json(cached.body);
  }

  const edgeCache = typeof caches === "undefined" ? null : caches.default;
  const cacheKey = `https://sports.cache.invalid/${encodeURIComponent(id)}`;
  if (edgeCache) {
    const hit = await edgeCache.match(cacheKey);
    if (hit) {
      const body = await hit.json();
      const expires = Date.parse(body.updated) + body.refresh_seconds * 1000;
      if (expires > Date.now()) {
        memory.set(id, { body, expires });
        return json(body);
      }
    }
  }

  const body = await build(teams, env, ctx, cached?.body);
  memory.set(id, { body, expires: Date.now() + body.refresh_seconds * 1000 });
  if (edgeCache) {
    const stored = new Response(JSON.stringify(body), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": `public, max-age=${body.refresh_seconds}`,
      },
    });
    ctx.waitUntil(edgeCache.put(cacheKey, stored));
  }
  return json(body);
}

// One game in full. Fresh for 15 seconds while it is live, a minute when it is
// about to start, ten in the hours after it, when the recap and highlights
// come in, otherwise longer. Cached like /api/sports, so several open screens
// cost ESPN one request per interval.
function gameRefreshSeconds(game, now) {
  if (game.state === "in") {
    return 15;
  }
  if (game.state === "pre") {
    return Date.parse(game.date) - now < 30 * MINUTE ? 60 : 5 * 60;
  }
  return now - Date.parse(game.date) < 12 * 60 * MINUTE ? 10 * 60 : 60 * 60;
}

// Both teams' injury reports. An extra: the game shows without them, and one
// team's shows without the other's.
async function injuryReports(league, game, ctx) {
  const [away, home] = await Promise.allSettled(
    [game.away.id, game.home.id].map((id) =>
      lasting(`injuries|${league}|${id}`, ctx, () => INJURIES_TTL, () => getTeamInjuries(league, id)),
    ),
  );
  if (away.status === "rejected" && home.status === "rejected") {
    return null;
  }
  return { away: away.value ?? null, home: home.value ?? null };
}

// An answer that stays fresh for its own refresh_seconds, kept in this
// instance and in Cloudflare's cache, so several open screens cost ESPN one
// request per interval. build() resolves to the body, with updated and
// refresh_seconds. If it fails, a stale answer beats none.
async function cachedAnswer(key, ctx, build) {
  const cached = memory.get(key);
  if (cached && cached.expires > Date.now()) {
    return json(cached.body);
  }

  const edgeCache = typeof caches === "undefined" ? null : caches.default;
  const cacheKey = `https://sports.cache.invalid/${encodeURIComponent(key)}`;
  if (edgeCache) {
    const hit = await edgeCache.match(cacheKey);
    if (hit) {
      const body = await hit.json();
      const expires = Date.parse(body.updated) + body.refresh_seconds * 1000;
      if (expires > Date.now()) {
        memory.set(key, { body, expires });
        return json(body);
      }
    }
  }

  let body;
  try {
    body = await build();
  } catch (error) {
    if (cached) {
      return json(cached.body);
    }
    throw error;
  }
  memory.set(key, { body, expires: Date.parse(body.updated) + body.refresh_seconds * 1000 });
  if (edgeCache) {
    const stored = new Response(JSON.stringify(body), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": `public, max-age=${body.refresh_seconds}`,
      },
    });
    ctx.waitUntil(edgeCache.put(cacheKey, stored));
  }
  return json(body);
}

async function game(url, ctx) {
  const league = String(url.searchParams.get("league") ?? "").toLowerCase();
  const id = String(url.searchParams.get("id") ?? "");
  if (!isSupportedLeague(league) || !/^\d{1,12}$/.test(id)) {
    return json({ error: "Unknown game" }, 400);
  }
  // "v2": bump when the answer's shape changes, so old cached answers are skipped.
  return cachedAnswer(`game|v2|${league}|${id}`, ctx, async () => {
    const detail = await getGameDetail(league, id);
    const injuries = detail.state === "pre" ? await injuryReports(league, detail, ctx) : null;
    const now = Date.now();
    return {
      ...detail,
      injuries,
      updated: new Date(now).toISOString(),
      refresh_seconds: gameRefreshSeconds(detail, now),
    };
  });
}

// Shared by the league's standings and every team's page.
function leagueStandings(league, ctx) {
  return lasting(
    `standings|${league}`,
    ctx,
    () => STANDINGS_TTL,
    () => getStandings(league),
  );
}

async function standings(url, ctx) {
  const league = String(url.searchParams.get("league") ?? "").toLowerCase();
  if (!isSupportedLeague(league)) {
    return json({ error: "Unknown league" }, 400);
  }
  return json({
    league: league.toUpperCase(),
    divisions: await leagueStandings(league, ctx),
    refresh_seconds: STANDINGS_TTL / 1000,
  });
}

// One team's page: a minute while one of its games is on or about to start,
// otherwise fifteen (the news interval).
function teamRefreshSeconds(games, now) {
  const busy = games.some(
    (g) => g.state === "in" || (g.state === "pre" && Date.parse(g.date) - now < 30 * MINUTE),
  );
  return busy ? 60 : 15 * 60;
}

// /api/team?league=nfl&team=pit: the team's season, its division's
// standings and its latest headlines (see getTeamSchedule and getStandings
// in espn.js). Standings and news are extras: the page shows without them.
async function team(url, ctx) {
  const league = String(url.searchParams.get("league") ?? "").toLowerCase();
  const abbr = String(url.searchParams.get("team") ?? "").toLowerCase();
  if (!isSupportedLeague(league) || !/^[a-z]{2,4}$/.test(abbr)) {
    return json({ error: "Unknown team" }, 400);
  }
  return cachedAnswer(`team|v2|${league}|${abbr}`, ctx, async () => {
    const season = await getTeamSchedule(league, abbr);
    const [standings, news] = await Promise.allSettled([
      leagueStandings(league, ctx),
      remember(`team-news:${league}:${abbr}`, NEWS_TTL, () =>
        getTeamNews(season.name, TEAM_NEWS_COUNT),
      ),
    ]);
    const divisions = standings.status === "fulfilled" ? standings.value : [];
    const now = Date.now();
    return {
      league: league.toUpperCase(),
      ...season,
      division: divisions.find((d) => d.rows.some((row) => row.abbr === season.abbr)) ?? null,
      news: news.status === "fulfilled" ? news.value : [],
      updated: new Date(now).toISOString(),
      refresh_seconds: teamRefreshSeconds(season.games, now),
    };
  });
}

const ROUTES = {
  "/api/sports": { answer: (url, env, ctx) => sports(env, ctx), failed: "Sports data unavailable" },
  "/api/game": { answer: (url, env, ctx) => game(url, ctx), failed: "Game data unavailable" },
  "/api/team": { answer: (url, env, ctx) => team(url, ctx), failed: "Team data unavailable" },
  "/api/standings": {
    answer: (url, env, ctx) => standings(url, ctx),
    failed: "Standings unavailable",
  },
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const route = Object.hasOwn(ROUTES, url.pathname) ? ROUTES[url.pathname] : null;
    if (!route) {
      return env.ASSETS.fetch(request);
    }
    if (request.method !== "GET") {
      return json({ error: "Method not allowed" }, 405);
    }
    try {
      return await route.answer(url, env, ctx);
    } catch {
      return json({ error: route.failed }, 502);
    }
  },
};
