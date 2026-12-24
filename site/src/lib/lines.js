// Betting lines in words. A line comes from the Worker as
//   { provider, spread, total, open: { spread, total } | null,
//     moneyline: { away, home } | null }
// where spread is the home team's line (negative: the home team is favored).

const MINUS = "\u2212";

// 7 → "+7", -2.5 → "−2.5", 0 → "PK" (a pick'em: no favorite).
export function signed(points) {
  if (points === 0) {
    return "PK";
  }
  return points > 0 ? `+${points}` : `${MINUS}${Math.abs(points)}`;
}

// The favorite and its line, "HOU −7", or "Pick'em". spread is home-based.
export function favoriteText(spread, away, home) {
  if (spread === null || spread === undefined) {
    return null;
  }
  if (spread === 0) {
    return "Pick'em";
  }
  return spread < 0 ? `${home.abbr} ${signed(spread)}` : `${away.abbr} ${signed(-spread)}`;
}

export function totalText(total) {
  return total === null || total === undefined ? null : `O/U ${total}`;
}

// "HOU −7 · O/U 35.5", or null when there is no line.
export function lineText(game) {
  const line = game.line;
  if (!line) {
    return null;
  }
  const parts = [favoriteText(line.spread, game.away, game.home), totalText(line.total)];
  return parts.filter(Boolean).join(" · ") || null;
}

// How a finished game went against the line:
//   { spread: { team: "PHI" | null, text: "PHI +7 covered" | "Push at HOU −7" } | null,
//     total: { result: "over" | "under" | "push", text: "Under 35.5" } | null }
// or null before the end, or without a line or scores.
export function lineResult(game) {
  const { line, away, home } = game;
  if (game.state !== "post" || !line) {
    return null;
  }
  if (typeof away.score !== "number" || typeof home.score !== "number") {
    return null;
  }

  let spread = null;
  if (typeof line.spread === "number") {
    // The home team's score with its line added, against the away team's.
    const margin = home.score + line.spread - away.score;
    if (margin === 0) {
      spread = { team: null, text: `Push at ${favoriteText(line.spread, away, home)}` };
    } else {
      const homeCovered = margin > 0;
      const team = homeCovered ? home.abbr : away.abbr;
      const points = homeCovered ? line.spread : -line.spread;
      spread = {
        team,
        text: points === 0 ? `${team} covered` : `${team} ${signed(points)} covered`,
      };
    }
  }

  let total = null;
  if (typeof line.total === "number") {
    const points = away.score + home.score;
    const result = points === line.total ? "push" : points > line.total ? "over" : "under";
    const word = { over: "Over", under: "Under", push: "Push" }[result];
    total = { result, text: `${word} ${line.total}` };
  }

  return spread || total ? { spread, total } : null;
}

// One line of text for a finished game: "PHI +7 covered · Under 35.5".
export function resultText(game) {
  const result = lineResult(game);
  if (!result) {
    return null;
  }
  return [result.spread?.text, result.total?.text].filter(Boolean).join(" · ");
}
