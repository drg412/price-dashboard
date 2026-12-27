// The playoff picture, worked out from the standings (/api/standings). ESPN's
// seeds already carry the league's tiebreakers; this only sorts teams into
// byes, first-round games, those still in the hunt, and those out.

// The NFL: seven teams per conference. The first seed sits out the first
// round; 2 hosts 7, 3 hosts 6, 4 hosts 5. Other leagues pair teams by
// division, so they have no entry here and no playoff picture.
const FORMATS = { NFL: { teams: 7, byes: 1 } };

export const hasPlayoffPicture = (league) => Object.hasOwn(FORMATS, league);

export const eliminated = (row) => /eliminated/i.test(row.clinched ?? "");
const clinched = (row) => Boolean(row.clincher) && !eliminated(row);

// "8-5-1" → wins minus losses.
function margin(row) {
  const [wins, losses] = String(row.record ?? "").split("-").map(Number);
  return (wins || 0) - (losses || 0);
}

// How far a team is from the last playoff place: "1½ games back".
function distance(row, last) {
  const games = (margin(last) - margin(row)) / 2;
  if (games <= 0) {
    return "Loses tiebreaker";
  }
  const whole = Math.floor(games);
  return `${whole || ""}${games % 1 ? "½" : ""} ${games > 1 ? "games" : "game"} back`;
}

// null when there is nothing to show (another league, no games played yet, or
// seeds missing), otherwise:
//   { decided,            // every place is settled
//     conferences: [{ name, byes: [row], games: [{ away, home }],
//                     hunt: [{ row, distance }], out: [row] }] }
export function playoffPicture(league, divisions) {
  const format = FORMATS[league];
  const rows = divisions.flatMap((d) => d.rows.map((row) => ({ ...row, conference: d.conference })));
  const played = rows.some((row) => /[1-9]/.test(row.record ?? ""));
  if (!format || !played || rows.some((row) => !row.seed)) {
    return null;
  }

  const conferences = [...new Set(rows.map((row) => row.conference))].map((name) => {
    const teams = rows.filter((row) => row.conference === name).sort((a, b) => a.seed - b.seed);
    const field = teams.slice(0, format.teams);
    const rest = teams.slice(format.teams);
    const playing = field.slice(format.byes);
    const last = field.at(-1);
    return {
      name,
      field,
      byes: field.slice(0, format.byes),
      games: playing
        .slice(0, playing.length / 2)
        .map((home, i) => ({ home, away: playing[playing.length - 1 - i] })),
      hunt: rest
        .filter((row) => !eliminated(row))
        .map((row) => ({ row, distance: distance(row, last) })),
      out: rest.filter(eliminated),
    };
  });

  const decided = conferences.every((c) => c.hunt.length === 0 && c.field.every(clinched));
  return { decided, conferences: conferences.map(({ field, ...conference }) => conference) };
}
