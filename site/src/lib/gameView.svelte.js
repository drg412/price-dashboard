// The full view of one game, opened by tapping it. The address gets
// "#game/<league>/<id>", so the phone's back button closes the view. Data comes
// from /api/game. While the view is open it refreshes as often as the Worker
// says: every 15 seconds during a live game. It stops when the view closes,
// and pauses while the page is in the background.

import { tick } from "svelte";

// What the dialog shows: { message } while loading or failing, { game } after.
export const gameView = $state({ shown: { message: "Loading…" } });

let dialog = null;
let timer = null;
let request = 0;
let shownKey = null;
let openedFromTile = false;

function hashGame() {
  const match = /^#game\/([a-z]{2,4})\/(\d{1,12})$/.exec(location.hash);
  return match ? { league: match[1], id: match[2], key: `${match[1]}/${match[2]}` } : null;
}

export function gameKey(league, id) {
  return `${league.toLowerCase()}/${id}`;
}

export function openGame(league, id) {
  openedFromTile = true;
  location.hash = `game/${gameKey(league, id)}`;
}

export function closeGame() {
  dialog?.close();
}

function schedule(seconds) {
  clearTimeout(timer);
  timer = setTimeout(loadGame, seconds * 1000);
}

async function loadGame() {
  const target = hashGame();
  if (!target || !dialog?.open) {
    return;
  }
  if (document.hidden) {
    return; // the visibilitychange listener loads it again
  }
  const ticket = ++request;
  let game;
  try {
    const response = await fetch(`/api/game?league=${target.league}&id=${target.id}`, {
      cache: "no-cache",
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    game = await response.json();
  } catch {
    if (ticket !== request) {
      return;
    }
    if (shownKey !== target.key) {
      gameView.shown = { message: "Game details are unavailable right now. Trying again…" };
    }
    schedule(30);
    return;
  }
  if (ticket !== request || hashGame()?.key !== target.key) {
    return;
  }
  // Svelte updates only what changed, so the reader keeps their place when it
  // is the same game; a different game starts at the top.
  const sameGame = target.key === shownKey;
  gameView.shown = { game };
  shownKey = target.key;
  if (!sameGame) {
    await tick();
    dialog.scrollTop = 0;
  }
  schedule(Math.max(10, Number(game.refresh_seconds) || 60));
}

// Make the dialog agree with the address.
function syncGame() {
  const target = hashGame();
  if (!target) {
    if (dialog.open) {
      dialog.close();
    }
    return;
  }
  if (!dialog.open) {
    if (shownKey !== target.key) {
      gameView.shown = { message: "Loading…" };
      shownKey = null;
    }
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  clearTimeout(timer);
  loadGame();
}

function onVisible() {
  if (!document.hidden && dialog.open) {
    clearTimeout(timer);
    loadGame();
  }
}

export function onGameClosed() {
  clearTimeout(timer);
  request++; // ignore an answer still on its way
  const closedKey = hashGame()?.key ?? shownKey;
  shownKey = null;
  if (hashGame() !== null) {
    if (openedFromTile) {
      history.back();
    } else {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }
  openedFromTile = false;
  // The tiles may have been redrawn while the view was open.
  for (const button of document.querySelectorAll("[data-game-key]")) {
    if (button.dataset.gameKey === closedKey) {
      button.focus({ preventScroll: true });
    }
  }
}

// Called once by the dialog component when it appears; returns the cleanup.
export function setupGames(element) {
  dialog = element;
  window.addEventListener("hashchange", syncGame);
  document.addEventListener("visibilitychange", onVisible);
  syncGame(); // a saved #game/… link
  return () => {
    window.removeEventListener("hashchange", syncGame);
    document.removeEventListener("visibilitychange", onVisible);
    clearTimeout(timer);
    dialog = null;
  };
}
