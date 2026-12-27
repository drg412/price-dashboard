// The standings behind the league section's Standings and Playoffs tabs, from
// /api/standings (served by the Worker). Asked for only while one of those
// tabs is open. (The full view loads its own; see sportsView.svelte.js.)

import { loadJson } from "./config.svelte.js";

export const standings = $state({
  league: null,
  divisions: null, // null until the first answer
  failed: false, // the latest request failed
});

const RETRY_MS = 60 * 1000;

// Loads a league's standings and keeps them fresh until the returned function
// is called.
export function followStandings(league) {
  let stopped = false;
  let timer;
  let due = 0;

  async function refresh() {
    clearTimeout(timer);
    if (document.hidden) {
      return; // the visibilitychange listener picks it up
    }
    due = Infinity; // one request at a time
    const data = await loadJson(`api/standings?league=${league.toLowerCase()}`);
    if (stopped) {
      return;
    }
    const ok = Array.isArray(data?.divisions) && data.divisions.length > 0;
    if (ok) {
      standings.league = league;
      standings.divisions = data.divisions;
    }
    standings.failed = !ok;
    const wait = ok ? Math.max(60, Number(data.refresh_seconds) || 900) * 1000 : RETRY_MS;
    due = Date.now() + wait;
    timer = setTimeout(refresh, wait);
  }

  const onVisible = () => {
    if (!document.hidden && Date.now() >= due) {
      refresh();
    }
  };
  document.addEventListener("visibilitychange", onVisible);
  refresh();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
