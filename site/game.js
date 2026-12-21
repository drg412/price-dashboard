"use strict";

// The full view of one game, opened by tapping it. The address gets
// "#game/<league>/<id>", so the phone's back button closes the view. Data comes
// from /api/game. While the view is open it refreshes as often as the Worker
// says: every 15 seconds during a live game. It stops when the view closes,
// and pauses while the page is in the background.

const gameView = {
  timezone: "America/New_York",
  timer: null,
  request: 0,
  shownKey: null,
  openedFromTile: false,
};

function hashGame() {
  const match = /^#game\/([a-z]{2,4})\/(\d{1,12})$/.exec(location.hash);
  return match ? { league: match[1], id: match[2], key: `${match[1]}/${match[2]}` } : null;
}

function openGame(league, id) {
  gameView.openedFromTile = true;
  location.hash = `game/${league.toLowerCase()}/${id}`;
}

// A button that opens a game, for the game tiles and team cards.
function gameButton(league, id, className) {
  const button = element("button", className);
  button.type = "button";
  button.dataset.gameKey = `${league.toLowerCase()}/${id}`;
  button.addEventListener("click", () => openGame(league, id));
  return button;
}

function periodName(game, number) {
  const label = game.periods[number - 1] ?? String(number);
  if (/OT$/.test(label)) {
    return label;
  }
  if (game.league === "MLB") {
    return `Inning ${label}`;
  }
  return game.league === "NHL" ? `P${label}` : `Q${label}`;
}

function scoreRow(side, game) {
  const row = element("div", side.hasBall ? "game-side has-ball" : "game-side");
  const who = element("p", "game-side-name");
  who.append(element("span", "cell-main", side.name));
  if (side.record) {
    who.append(element("span", "cell-sub", side.record));
  }
  const score = element("p", "game-side-score", game.state === "pre" ? "" : String(side.score ?? "–"));
  if (side.hasBall) {
    score.prepend(ballMark(), " ");
  }
  row.append(who, score);
  return row;
}

function statusLine(game) {
  const line = element("p", "game-detail-status");
  if (game.state === "in") {
    line.append(element("span", "live-badge", "Live"), ` ${game.detail}`);
  } else if (game.state === "pre") {
    line.textContent = gameTime({ date: game.date, timeValid: true }, gameView.timezone);
  } else {
    line.textContent = game.detail || "Final";
  }
  return line;
}

function winBar(game) {
  const { away, home } = game.winProbability;
  const wrap = element("div", "win-chance");
  wrap.append(
    element("p", "win-label", `Win chance: ${game.away.abbr} ${away}% · ${game.home.abbr} ${home}%`),
  );
  const bar = element("div", "win-bar");
  bar.setAttribute("aria-hidden", "true");
  const awayPart = element("span", "win-away");
  awayPart.style.width = `${away}%`;
  bar.append(awayPart, element("span", "win-home"));
  wrap.append(bar);
  return wrap;
}

function lineScore(game) {
  const headings = [{ label: "Team" }, ...game.periods.map((label) => ({ label, numeric: true }))];
  headings.push({ label: "T", numeric: true });
  const rows = [game.away, game.home].map((side) => [
    element("td", "", side.abbr),
    ...game.periods.map((_, i) => element("td", "num", String(side.linescores[i] ?? "–"))),
    element("td", "num total", game.state === "pre" ? "–" : String(side.score ?? "–")),
  ]);
  return dataTable("Score by period", headings, rows);
}

function playList(plays, game) {
  const list = element("ol", "plays");
  for (const play of plays) {
    const item = element("li");
    const when = [play.period ? periodName(game, play.period) : "", play.clock, play.downDistance]
      .filter(Boolean)
      .join(" · ");
    if (when) {
      item.append(element("span", "cell-sub", when));
    }
    item.append(element("span", "play-text", play.text));
    list.append(item);
  }
  return list;
}

function scoringList(game) {
  const list = element("ol", "plays");
  for (const play of game.scoring) {
    const item = element("li");
    const when = [play.period ? periodName(game, play.period) : "", play.clock, play.team]
      .filter(Boolean)
      .join(" · ");
    item.append(element("span", "cell-sub", when));
    const line = element("span", "play-text", play.text);
    if (play.away !== null && play.home !== null) {
      line.append(
        " ",
        element("strong", "", `${game.away.abbr} ${play.away}–${play.home} ${game.home.abbr}`),
      );
    }
    item.append(line);
    list.append(item);
  }
  return list;
}

function renderGameDetail(game) {
  const body = $("game-body");

  const head = element("header", "detail-head");
  const titles = element("div");
  const title = element("h2", "detail-title", `${game.away.abbr} at ${game.home.abbr}`);
  title.id = "game-title";
  titles.append(title, element("p", "item-meta", [game.league, game.broadcast].filter(Boolean).join(" · ")));
  const close = element("button", "detail-close", "Close");
  close.type = "button";
  close.addEventListener("click", () => $("game-detail").close());
  head.append(titles, close);

  const board = element("div", "game-board");
  board.append(scoreRow(game.away, game), scoreRow(game.home, game), statusLine(game));

  const parts = [head, board];

  if (game.state === "in") {
    const now = element("div", "game-now");
    if (game.situation?.downDistance) {
      now.append(downLine(game.situation, "team-down"));
    }
    if (game.situation?.lastPlay) {
      const last = element("p", "game-last-play");
      last.append(element("span", "cell-sub", "Last play"), element("span", "", game.situation.lastPlay));
      now.append(last);
    }
    if (game.winProbability) {
      now.append(winBar(game));
    }
    now.append(
      element(
        "p",
        "muted small",
        `Updates every ${game.refresh_seconds} seconds · ${new Intl.DateTimeFormat("en-US", {
          timeZone: gameView.timezone,
          hour: "numeric",
          minute: "2-digit",
          second: "2-digit",
        }).format(new Date(game.updated))}`,
      ),
    );
    parts.push(now);
  }

  if (game.periods.length > 0) {
    parts.push(detailSection("Score by period", lineScore(game)));
  }

  if (game.drive && game.drive.plays.length > 0) {
    const intro = element(
      "p",
      "muted small",
      [game.drive.team && `${game.drive.team} drive`, game.drive.summary].filter(Boolean).join(": "),
    );
    parts.push(detailSection("Current drive", intro, playList(game.drive.plays, game)));
  }

  if (game.scoring.length > 0) {
    parts.push(detailSection("Scoring", scoringList(game)));
  }

  if (game.state !== "pre" && game.stats.length > 0) {
    parts.push(
      detailSection(
        "Team stats",
        dataTable(
          "Team stats",
          [{ label: "" }, { label: game.away.abbr, numeric: true }, { label: game.home.abbr, numeric: true }],
          game.stats.map((row) => [
            element("td", "", row.label),
            element("td", "num", row.away),
            element("td", "num", row.home),
          ]),
        ),
      ),
    );
  }

  if (game.leaders.length > 0) {
    const leaderCell = (leader) => {
      const cell = element("td");
      if (leader) {
        cell.append(element("span", "cell-main", leader.name), element("span", "cell-sub", leader.value));
      } else {
        cell.textContent = "–";
      }
      return cell;
    };
    parts.push(
      detailSection(
        game.state === "pre" ? "Season leaders" : "Leaders",
        dataTable(
          "Leaders",
          [{ label: "" }, { label: game.away.abbr }, { label: game.home.abbr }],
          game.leaders.map((row) => [
            element("td", "", row.category),
            leaderCell(row.away),
            leaderCell(row.home),
          ]),
        ),
      ),
    );
  }

  const facts = element("dl", "facts");
  const addFact = (label, value) => {
    if (value) {
      facts.append(element("dt", "", label), element("dd", "", value));
    }
  };
  addFact("Start", game.date ? gameTime({ date: game.date, timeValid: true }, gameView.timezone) : "");
  addFact("Where", game.venue);
  addFact("TV", game.broadcast);
  if (facts.childElementCount > 0) {
    parts.push(detailSection("About this game", facts));
  }

  body.replaceChildren(...parts);
}

function renderGameMessage(text) {
  const body = $("game-body");
  const head = element("header", "detail-head");
  const title = element("h2", "detail-title", "Game");
  title.id = "game-title";
  const close = element("button", "detail-close", "Close");
  close.type = "button";
  close.addEventListener("click", () => $("game-detail").close());
  head.append(title, close);
  body.replaceChildren(head, element("p", "muted", text));
}

function scheduleGame(seconds) {
  clearTimeout(gameView.timer);
  gameView.timer = setTimeout(loadGame, seconds * 1000);
}

async function loadGame() {
  const target = hashGame();
  if (!target || !$("game-detail").open) {
    return;
  }
  if (document.hidden) {
    return; // the visibilitychange listener loads it again
  }
  const ticket = ++gameView.request;
  let game;
  try {
    const response = await fetch(
      `/api/game?league=${target.league}&id=${target.id}`,
      { cache: "no-cache" },
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    game = await response.json();
  } catch {
    if (ticket !== gameView.request) {
      return;
    }
    if (gameView.shownKey !== target.key) {
      renderGameMessage("Game details are unavailable right now. Trying again…");
    }
    scheduleGame(30);
    return;
  }
  if (ticket !== gameView.request || hashGame()?.key !== target.key) {
    return;
  }
  // Redraw, keeping the reader's place when it is the same game.
  const dialog = $("game-detail");
  const scroll = target.key === gameView.shownKey ? dialog.scrollTop : 0;
  renderGameDetail(game);
  dialog.scrollTop = scroll;
  gameView.shownKey = target.key;
  scheduleGame(Math.max(10, Number(game.refresh_seconds) || 60));
}

// Make the dialog agree with the address.
function syncGame() {
  const dialog = $("game-detail");
  const target = hashGame();
  if (!target) {
    if (dialog.open) {
      dialog.close();
    }
    return;
  }
  if (!dialog.open) {
    if (gameView.shownKey !== target.key) {
      renderGameMessage("Loading…");
      gameView.shownKey = null;
    }
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  clearTimeout(gameView.timer);
  loadGame();
}

function setupGames(timezone) {
  gameView.timezone = timezone;
  const dialog = $("game-detail");
  window.addEventListener("hashchange", syncGame);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && dialog.open) {
      clearTimeout(gameView.timer);
      loadGame();
    }
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  });
  dialog.addEventListener("close", () => {
    clearTimeout(gameView.timer);
    gameView.request++; // ignore an answer still on its way
    const closedKey = hashGame()?.key ?? gameView.shownKey;
    gameView.shownKey = null;
    if (hashGame() !== null) {
      if (gameView.openedFromTile) {
        history.back();
      } else {
        history.replaceState(null, "", location.pathname + location.search);
      }
    }
    gameView.openedFromTile = false;
    for (const button of document.querySelectorAll("[data-game-key]")) {
      if (button.dataset.gameKey === closedKey) {
        button.focus({ preventScroll: true });
      }
    }
  });
  syncGame(); // a saved #game/… link
}
