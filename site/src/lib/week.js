// Sorts a week of games into what the league section shows: today's games as
// cards, later ones in a "coming up" list and earlier ones in a "final" list,
// each list grouped by day.
//
// The sports day rolls over at 4 AM, not midnight, so a late Monday game stays
// a card until the night is over (the Worker uses the same rule). A game still
// in progress is always a card, however late it runs.

const ROLLOVER_MS = 4 * 60 * 60 * 1000;

// "2026-12-24": the sports day a moment belongs to, in the given timezone.
export function sportsDay(time, timezone) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(time - ROLLOVER_MS));
}

// "Thursday, Dec 24"
function dayLabel(time, timezone) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "long",
    month: "short",
    day: "numeric",
  }).format(new Date(time - ROLLOVER_MS));
}

function byDay(games, timezone) {
  const days = [];
  for (const game of games) {
    const time = Date.parse(game.date);
    const key = sportsDay(time, timezone);
    let day = days.at(-1);
    if (day?.key !== key) {
      day = { key, label: dayLabel(time, timezone), games: [] };
      days.push(day);
    }
    day.games.push(game);
  }
  return days;
}

export function arrangeWeek(games, now, timezone) {
  const today = sportsDay(now, timezone);
  const cards = [];
  const upcoming = [];
  const finals = [];
  const sorted = [...games].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  for (const game of sorted) {
    const day = sportsDay(Date.parse(game.date), timezone);
    if (game.state === "in" || day === today) {
      cards.push(game);
    } else if (day > today || game.state !== "post") {
      // Later this week, or an earlier game that never finished (postponed).
      upcoming.push(game);
    } else {
      finals.push(game);
    }
  }
  return { cards, upcoming: byDay(upcoming, timezone), finals: byDay(finals, timezone) };
}
