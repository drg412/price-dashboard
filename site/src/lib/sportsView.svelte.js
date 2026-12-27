// The full view of one game, one team or a league's standings, opened by
// tapping it. The address gets "#game/<league>/<id>", "#team/<league>/<abbr>"
// or "#standings/<league>", so a saved link opens it directly. Data comes from
// /api/game, /api/team or /api/standings. While the view is open
// it refreshes as often as the Worker says (every 15 seconds during a live
// game), stops when it closes, and pauses while the page is in the background.
//
// A team links to its games and a game to its teams, so the view keeps a
// trail: each step adds a history entry, the back button steps back along it,
// and Close leaves the whole trail at once, back to the dashboard.

import { tick } from "svelte";

// What the dialog shows: { message } while loading or failing, then { game },
// { team } or { standings }. loading is true while a different one is on its way.
export const sportsView = $state({ shown: { message: "Loading…" }, loading: false });

const ROUTES = {
  game: {
    pattern: /^#game\/([a-z]{2,4})\/(\d{1,12})$/,
    url: (league, id) => `/api/game?league=${league}&id=${id}`,
    failed: "Game details are unavailable right now. Trying again…",
  },
  team: {
    pattern: /^#team\/([a-z]{2,4})\/([a-z]{2,4})$/,
    url: (league, abbr) => `/api/team?league=${league}&team=${abbr}`,
    failed: "Team details are unavailable right now. Trying again…",
  },
  standings: {
    pattern: /^#standings\/([a-z]{2,4})$/,
    url: (league) => `/api/standings?league=${league}`,
    failed: "Standings are unavailable right now. Trying again…",
  },
};

let dialog = null;
let timer = null;
let request = 0;
let shownKey = null;
let syncedHash = null;
let opener = null; // what opened the view, to return focus to on close
let leaving = false; // Close is stepping back along the trail

// id is left out for a league's standings.
export function viewKey(kind, league, id) {
  return [kind, league, id]
    .filter((part) => part !== undefined)
    .join("/")
    .toLowerCase();
}

function target() {
  for (const [kind, route] of Object.entries(ROUTES)) {
    const match = route.pattern.exec(location.hash);
    if (match) {
      return { kind, league: match[1], id: match[2], key: viewKey(kind, match[1], match[2]) };
    }
  }
  return null;
}

// How many entries the trail has added to the history (0 for a saved link).
const depth = () => history.state?.sportsViewDepth ?? 0;

function open(kind, league, id, element) {
  const key = viewKey(kind, league, id);
  if (dialog?.open && target()?.key === key) {
    return;
  }
  if (!dialog?.open) {
    opener = element ? { element, key: element.dataset?.view ?? null } : null;
  }
  history.pushState({ sportsViewDepth: (dialog?.open ? depth() : 0) + 1 }, "", `#${key}`);
  sync();
}

export function openGame(league, id, element) {
  open("game", league, id, element);
}

export function openTeam(league, abbr, element) {
  open("team", league, abbr, element);
}

export function openStandings(league, element) {
  open("standings", league, undefined, element);
}

export function closeView() {
  dialog?.close();
}

function schedule(seconds) {
  clearTimeout(timer);
  timer = setTimeout(load, seconds * 1000);
}

async function load() {
  const wanted = target();
  if (!wanted || !dialog?.open) {
    return;
  }
  if (document.hidden) {
    return; // the visibilitychange listener loads it again
  }
  const ticket = ++request;
  sportsView.loading = wanted.key !== shownKey;
  let data;
  try {
    const response = await fetch(ROUTES[wanted.kind].url(wanted.league, wanted.id), {
      cache: "no-cache",
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    data = await response.json();
  } catch {
    if (ticket !== request) {
      return;
    }
    if (shownKey !== wanted.key) {
      sportsView.shown = { message: ROUTES[wanted.kind].failed };
      shownKey = null;
    }
    sportsView.loading = false;
    schedule(30);
    return;
  }
  if (ticket !== request || target()?.key !== wanted.key) {
    return;
  }
  // Svelte updates only what changed, so the reader keeps their place when it
  // is the same game or team; a different one starts at the top.
  const same = wanted.key === shownKey;
  sportsView.shown = { [wanted.kind]: data };
  sportsView.loading = false;
  shownKey = wanted.key;
  if (!same) {
    await tick();
    dialog.scrollTop = 0;
    // The button that was tapped is gone with the old view; keep the
    // keyboard and screen readers in the dialog, at its title.
    if (!dialog.contains(document.activeElement) || document.activeElement === dialog) {
      dialog.querySelector(".detail-title")?.focus({ preventScroll: true });
    }
  }
  schedule(Math.max(10, Number(data.refresh_seconds) || 60));
}

// Make the dialog agree with the address.
function sync() {
  if (leaving) {
    // Close stepped back to where the trail began. A saved link began on a
    // view's address, so drop that too.
    leaving = false;
    if (target()) {
      history.replaceState(null, "", location.pathname + location.search);
    }
    syncedHash = null;
    return;
  }
  const wanted = target();
  if (!wanted) {
    syncedHash = null;
    if (dialog.open) {
      dialog.close();
    }
    return;
  }
  // The back button fires both popstate and hashchange; act once.
  if (dialog.open && syncedHash === location.hash) {
    return;
  }
  syncedHash = location.hash;
  if (!dialog.open) {
    if (shownKey !== wanted.key) {
      sportsView.shown = { message: "Loading…" };
      shownKey = null;
    }
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  clearTimeout(timer);
  load();
}

function onVisible() {
  if (!document.hidden && dialog.open) {
    clearTimeout(timer);
    load();
  }
}

// The dialog closed: by Close, Escape, a click outside, or the back button.
export function onViewClosed() {
  clearTimeout(timer);
  request++; // ignore an answer still on its way
  shownKey = null;
  syncedHash = null;
  sportsView.loading = false;
  if (target()) {
    const steps = depth();
    if (steps > 0) {
      leaving = true;
      history.go(-steps);
    } else {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }
  // Back to what opened the view. It may have been redrawn while the view
  // was open, so look it up again by its key if needed.
  const back =
    opener?.element?.isConnected
      ? opener.element
      : opener?.key && document.querySelector(`[data-view="${CSS.escape(opener.key)}"]`);
  back?.focus({ preventScroll: true });
  opener = null;
}

// Called once by the dialog component when it appears; returns the cleanup.
export function setupSportsView(element) {
  dialog = element;
  window.addEventListener("popstate", sync);
  window.addEventListener("hashchange", sync);
  document.addEventListener("visibilitychange", onVisible);
  sync(); // a saved link
  return () => {
    window.removeEventListener("popstate", sync);
    window.removeEventListener("hashchange", sync);
    document.removeEventListener("visibilitychange", onVisible);
    clearTimeout(timer);
    dialog = null;
  };
}
