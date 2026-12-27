// The sports data behind the local teams and the league section: one request
// to /api/sports (served by the Worker) feeds both, on one timer. The Worker
// says how soon to ask again: a minute during games, up to half an hour on
// quiet days.

import { loadJson } from "./config.svelte.js";

export const sports = $state({
  teams: null, // null until the first answer
  featured: null, // the league section; null hides it
  failed: false, // the latest request failed
  now: Date.now(), // ticks each minute, so games move from list to cards on time
});

// Is this one of the local teams? They are picked out in the standings.
export function isLocalTeam(league, abbr) {
  const key = `${league}:${abbr}`.toLowerCase();
  return sports.teams?.some((team) => team.key === key) ?? false;
}

const TICK_MS = 60 * 1000;

const MIN_WAIT_S = 60;
const MAX_WAIT_S = 1800;

export function startSports() {
  let lastRun = 0;
  let waitMs = 5 * 60 * 1000;
  let timer;

  async function refresh() {
    clearTimeout(timer);
    lastRun = Date.now();
    const data = await loadJson("api/sports");
    if (data && Array.isArray(data.teams)) {
      sports.teams = data.teams;
      sports.featured = data.featured ?? null;
      sports.failed = false;
      const seconds = Number(data.refresh_seconds);
      waitMs =
        Math.min(Math.max(Number.isFinite(seconds) ? seconds : 300, MIN_WAIT_S), MAX_WAIT_S) *
        1000;
    } else {
      // Keep showing what we had; the sections only say "unavailable" when
      // there is nothing to show.
      sports.failed = true;
    }
    timer = setTimeout(refresh, waitMs);
  }

  // Phones pause timers in background tabs; catch up when the page returns.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      return;
    }
    sports.now = Date.now();
    if (Date.now() - lastRun > waitMs) {
      refresh();
    }
  });
  setInterval(() => {
    sports.now = Date.now();
  }, TICK_MS);
  refresh();
}
