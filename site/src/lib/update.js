// Keeps open tabs up to date. A tab fetches new scores and prices by itself but
// would run the code it was opened with for as long as it stays open, so now
// and then it compares its version with the site's (version.json, written by
// vite.config.js) and reloads when they differ.
//
// It never reloads under someone's hands: only after a minute without a tap,
// key, scroll or mouse movement, or ten with a game, team or item open. A tab
// that was left and comes back is idle by that rule, so it updates on return.
// A reload keeps the address, so an open view opens again.

const MINUTE = 60 * 1000;
const CHECK_MS = 5 * MINUTE;
const IDLE_MS = MINUTE;
const IDLE_IN_VIEW_MS = 10 * MINUTE;
const RETRY_MS = 60 * MINUTE;
const TRIED = "grandview-update"; // sessionStorage: { version, at }

// The site's version, or null: offline, a failed answer, or a login that has
// run out (it redirects; reloading then would swap the page for a login form).
async function siteVersion() {
  try {
    const response = await fetch("version.json", { cache: "no-store", redirect: "error" });
    const version = response.ok ? (await response.json()).version : null;
    return typeof version === "string" ? version : null;
  } catch {
    return null;
  }
}

// Notes that this tab is about to reload for a version. False if it already
// did within the hour and still got the old page, or if it cannot take the
// note: without it, a stale copy of the page would reload forever.
function mayReloadFor(version) {
  try {
    const tried = JSON.parse(sessionStorage.getItem(TRIED));
    if (tried?.version === version && Date.now() - tried.at < RETRY_MS) {
      return false;
    }
    sessionStorage.setItem(TRIED, JSON.stringify({ version, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function keepUpToDate() {
  let lastActive = Date.now();
  let lastCheck = Date.now();
  let checking = false;

  const active = (event) => {
    // Browsers also report a mouse at rest when something moves under it.
    if (event.type !== "pointermove" || event.movementX || event.movementY) {
      lastActive = Date.now();
    }
  };
  for (const type of ["pointerdown", "pointermove", "touchmove", "wheel", "keydown"]) {
    window.addEventListener(type, active, { capture: true, passive: true });
  }

  const idle = () =>
    Date.now() - lastActive >=
    (document.querySelector("dialog[open]") ? IDLE_IN_VIEW_MS : IDLE_MS);

  async function check() {
    if (checking || !idle()) {
      return;
    }
    checking = true;
    const version = await siteVersion();
    checking = false;
    if (version === null || version === __PAGE_VERSION__) {
      lastCheck = Date.now();
    } else if (idle()) {
      lastCheck = Date.now();
      if (mayReloadFor(version)) {
        location.reload();
      }
    }
    // Otherwise someone just came back: ask again at the next quiet minute.
  }

  setInterval(() => {
    if (Date.now() - lastCheck >= CHECK_MS) {
      check();
    }
  }, MINUTE);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      check();
    }
  });
}
