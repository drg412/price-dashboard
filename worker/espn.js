// ESPN adapter: the only file that knows ESPN's URLs and response format.
//
// ESPN's public endpoints are unofficial and can change without notice. To
// switch to another source, write a module with the same getTeam() signature
// and return shape, and change the import in index.js.
//
// getTeam() resolves to:
//   {
//     key: "nfl:pit", league: "NFL", name: "Steelers", record: "6-2" | null,
//     offseason: boolean,
//     live: Game | null,   // in progress now
//     last: Game | null,   // most recent finished game
//     next: Game | null,   // next scheduled game
//   }
// where Game is:
//   { id, date, timeValid, state, home, opponent, opponentName, teamScore,
//     opponentScore, detail, situation, broadcast }
//
// getTeamSchedule() resolves to one team's season, every game as above:
//   { abbr: "PIT", name: "Pittsburgh Steelers", shortName: "Steelers",
//     record: "8-5-1" | null, standing: "2nd in AFC North" | null, games: [Game] }
//
// getStandings() resolves to the league's divisions, each ranked:
//   [{ name: "AFC North", conference: "AFC", rows: [StandingRow] }]
//   StandingRow = { abbr, name, record, pct, gamesBehind, points, gamesPlayed,
//     streak, home, road, division, lastTen, seed, clincher, clinched }
//   (strings as ESPN shows them, or null; points and gamesPlayed are numbers;
//   clincher is ESPN's code, "z", "y", "e"…, and clinched its meaning,
//   "Clinched Division", "Eliminated from Playoff Contention"…)
//
// getDayGames() resolves to every game in a league on one day:
//   [{ id, date, state: "pre" | "in" | "post", detail, situation, broadcast,
//      line, away: Side, home: Side }]   Side = { abbr, name, score, winner }
//   broadcast is the TV channel(s), e.g. "ESPN, ABC", or null.
//   line is the betting line (see lineOf) or null; ESPN's scoreboard drops it
//   once a game is over, so getGameLine() fetches it for finished games.
// getWeekGames() resolves to the current week's games (football), in the same
// form: { label: "Week 16", games: [...] }.
//
// situation is null except during a game, and then only for the parts ESPN
// gives (football: who has the ball, down and distance):
//   { possession: "MIN" | null, downDistance: "2nd & 1 at DET 20" | null,
//     redZone: boolean }
//
// getLeagueNews() resolves to:
//   [{ headline, url, source, published }]
//
// getGameDetail() resolves to one game in full (every part but the teams may
// be empty, depending on the sport and how far the game has got):
//   { id, league, state, detail, date, venue, broadcast,
//     away: GameSide, home: GameSide, periods: ["1", "2", "3", "4", "OT"],
//     situation: { possession, downDistance, redZone, lastPlay } | null,
//     winProbability: { away, home } | null,      // whole percents, live only
//     drive: { team, summary, plays: [Play] } | null,   // newest play first
//     scoring: [{ period, clock, team, text, away, home }],
//     stats: [{ label, away, home }],
//     leaders: [{ category, away: Leader | null, home: Leader | null }],
//     box: { away: [StatGroup], home: [StatGroup] } | null,   // player by player
//     article: { kind: "Preview" | "Recap", headline, summary, url, source,
//       published } | null,
//     videos: [{ headline, url, seconds }],
//     line }
//   GameSide = { id, abbr, name, record, score, linescores: [number], hasBall }
//   Play = { period, clock, downDistance, text }   Leader = { name, value }
//   StatGroup = { title: "Passing", columns: ["C/ATT", "YDS"],
//     rows: [{ name, position, values: ["16/28", "114"] }] }
// Game ids come from the id field of getDayGames() and getTeam() games.
//
// getTeamInjuries() resolves to one team's injury report, by GameSide id:
//   { players: [{ name, position, injury: "Shoulder (right)", status: "Out" }],
//     notInjured: [{ name, position }],   // held out by the coach
//     partial }   // true: ESPN's list was full, so older injuries may be missing

const BASE = "https://site.api.espn.com/apis/site/v2/sports";

const LEAGUE_PATHS = {
  nfl: "football/nfl",
  nhl: "hockey/nhl",
  mlb: "baseball/mlb",
  nba: "basketball/nba",
};

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export function isSupportedLeague(league) {
  return Object.hasOwn(LEAGUE_PATHS, league);
}

async function getJson(url) {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`ESPN responded ${response.status}`);
  }
  return response.json();
}

// The schedule endpoint gives scores as { value, displayValue }; the
// scoreboard endpoint gives them as strings.
function scoreOf(competitor) {
  const raw = competitor.score;
  if (raw === null || raw === undefined || raw === "") {
    return null;
  }
  const value = Number(typeof raw === "object" ? raw.value : raw);
  return Number.isFinite(value) ? value : null;
}

// The state of play in a game under way. ESPN names the team with the ball
// by its id, so it is looked up among the game's two teams.
function situationOf(competition) {
  const situation = competition?.situation;
  if (competition?.status?.type?.state !== "in" || !situation) {
    return null;
  }
  const holder = (competition.competitors ?? []).find(
    (c) => situation.possession && String(c.team?.id) === String(situation.possession),
  );
  const possession = holder?.team?.abbreviation ?? null;
  const downDistance =
    String(situation.downDistanceText || situation.shortDownDistanceText || "").trim() ||
    null;
  if (!possession && !downDistance) {
    return null;
  }
  return { possession, downDistance, redZone: situation.isRedZone === true };
}

// The betting line, read from any of ESPN's three odds formats (the
// scoreboard's odds, the game summary's pickcenter, the core API's odds) into:
//   { provider: "DraftKings", spread, total,
//     open: { spread, total } | null, moneyline: { away: "+117", home: "-138" } | null }
// spread is the home team's line: negative when the home team is favored
// (PIT -2.5 at home is -2.5), positive when the away team is, 0 for a pick'em.
// total is the over/under. Any number can be null. ESPN's betting links are
// left out on purpose.
function lineOf(odds, awayAbbr, homeAbbr) {
  if (!odds || typeof odds !== "object") {
    return null;
  }
  const number = (value) => {
    const raw = String(value ?? "").trim().replace(/^[ou]/i, "");
    if (/^(even|pk|pick)/i.test(raw)) {
      return 0;
    }
    const parsed = Number(raw);
    return raw !== "" && Number.isFinite(parsed) ? parsed : null;
  };
  const american = (value) => {
    const raw = String(value ?? "").trim();
    if (raw === "" || !Number.isFinite(Number(raw))) {
      return /^even$/i.test(raw) ? "EVEN" : null;
    }
    return Number(raw) > 0 && !raw.startsWith("+") ? `+${raw}` : raw;
  };

  // "PIT -2.5" names the favorite, so it settles which side the number is on.
  let spread = null;
  const details = String(odds.details ?? "").trim();
  const named = /^([A-Z]{2,4})\s+([-+]?\d+(?:\.\d+)?)$/i.exec(details);
  if (named) {
    const favorite = named[1].toUpperCase();
    const points = Math.abs(Number(named[2]));
    if (favorite === homeAbbr) {
      spread = points === 0 ? 0 : -points;
    } else if (favorite === awayAbbr) {
      spread = points;
    }
  } else if (/^(even|pk|pick)/i.test(details)) {
    spread = 0;
  }
  spread ??= number(odds.spread);
  const total = number(odds.overUnder);
  if (spread === null && total === null) {
    return null;
  }

  // Opening numbers: scoreboard and pickcenter put them under pointSpread and
  // total; the core API under each team's odds and open.total.
  const openSpread =
    number(odds.pointSpread?.home?.open?.line) ??
    number(odds.homeTeamOdds?.open?.pointSpread?.american);
  const openTotal =
    number(odds.total?.over?.open?.line) ?? number(odds.open?.total?.american);
  const away =
    american(odds.moneyline?.away?.close?.odds) ?? american(odds.awayTeamOdds?.moneyLine);
  const home =
    american(odds.moneyline?.home?.close?.odds) ?? american(odds.homeTeamOdds?.moneyLine);

  return {
    provider: String(odds.provider?.displayName ?? odds.provider?.name ?? "").trim() || null,
    spread,
    total,
    open: openSpread !== null || openTotal !== null ? { spread: openSpread, total: openTotal } : null,
    moneyline: away || home ? { away, home } : null,
  };
}

// The pre-game line from a list of providers. ESPN may also list the
// sportsbook's in-game odds ("DraftKings - Live Odds"), even first; after a
// game those hold the last in-game numbers, not the closing line.
function pregameOdds(list) {
  return [...(Array.isArray(list) ? list : [])]
    .filter((odds) => !/live/i.test(`${odds?.provider?.name ?? ""} ${odds?.provider?.displayName ?? ""}`))
    .sort((a, b) => (a.provider?.priority ?? 99) - (b.provider?.priority ?? 99))[0];
}

// The closing line of one game, for games the scoreboard no longer lines.
// ESPN's core API answers with about 10 KB per game, against about 650 KB for
// the full game summary.
export async function getGameLine(league, id, awayAbbr, homeAbbr) {
  const [sport, name] = LEAGUE_PATHS[league].split("/");
  const odds = await getJson(
    `https://sports.core.api.espn.com/v2/sports/${sport}/leagues/${name}/events/${id}/competitions/${id}/odds`,
  );
  return lineOf(pregameOdds(odds.items), awayAbbr, homeAbbr);
}

// The national TV channel(s), e.g. "ESPN, ABC". The scoreboard lists names;
// the per-game summary lists media.
function broadcastOf(competition) {
  const names = (competition?.broadcasts ?? []).flatMap((b) =>
    Array.isArray(b.names) ? b.names : [b.media?.shortName],
  );
  const channels = [...new Set(names.map((n) => String(n ?? "").trim()).filter(Boolean))];
  return channels.join(", ") || null;
}

// Reduce one ESPN event to the game as seen by our team.
function describe(event, abbr) {
  const competition = event?.competitions?.[0];
  const competitors = competition?.competitors ?? [];
  const us = competitors.find(
    (c) => c.team?.abbreviation?.toLowerCase() === abbr,
  );
  const them = competitors.find((c) => c !== us);
  const time = Date.parse(event?.date);
  if (!us || !them || !Number.isFinite(time)) {
    return null;
  }
  const type = competition.status?.type ?? {};
  return {
    id: String(event.id),
    time,
    state: type.state, // "pre" | "in" | "post"
    completed: type.completed === true,
    game: {
      id: String(event.id),
      date: new Date(time).toISOString(),
      timeValid: event.timeValid !== false,
      state: type.state ?? "pre",
      broadcast: broadcastOf(competition),
      home: us.homeAway === "home",
      opponent: them.team?.abbreviation ?? "?",
      opponentName:
        them.team?.shortDisplayName ?? them.team?.displayName ?? "Opponent",
      teamScore: scoreOf(us),
      opponentScore: scoreOf(them),
      detail: type.shortDetail ?? type.description ?? "",
      situation: situationOf(competition),
    },
  };
}

// day is "YYYYMMDD".
export async function getDayGames(league, day) {
  const scoreboard = await getJson(
    `${BASE}/${LEAGUE_PATHS[league]}/scoreboard?dates=${day}`,
  );
  return scoreboardGames(scoreboard);
}

// The league's current week (football): ESPN's scoreboard without a date
// answers with every game of the week it considers current, Thursday through
// Monday, and moves on to the next week by itself early in the week.
// Resolves to { label: "Week 16" | "Wild Card" | …, games: [as getDayGames] }.
export async function getWeekGames(league) {
  const scoreboard = await getJson(`${BASE}/${LEAGUE_PATHS[league]}/scoreboard`);
  const seasonType = String(scoreboard.season?.type ?? "");
  const week = String(scoreboard.week?.number ?? "");
  // The calendar names the week: "Week 16", or "Wild Card" in the playoffs.
  const entry = (scoreboard.leagues?.[0]?.calendar ?? [])
    .find((type) => String(type.value) === seasonType)
    ?.entries?.find((e) => String(e.value) === week);
  return {
    label: entry?.label ?? (week ? `Week ${week}` : null),
    games: scoreboardGames(scoreboard),
  };
}

function scoreboardGames(scoreboard) {
  const side = (competitor) => ({
    abbr: competitor?.team?.abbreviation ?? "?",
    name: competitor?.team?.shortDisplayName ?? competitor?.team?.displayName ?? "?",
    score: competitor ? scoreOf(competitor) : null,
    winner: competitor?.winner === true,
  });
  return (scoreboard.events ?? [])
    .map((event) => {
      const competition = event.competitions?.[0];
      const competitors = competition?.competitors ?? [];
      const time = Date.parse(event.date);
      if (competitors.length !== 2 || !Number.isFinite(time)) {
        return null;
      }
      const type = competition.status?.type ?? {};
      const away = side(competitors.find((c) => c.homeAway === "away") ?? competitors[1]);
      const home = side(competitors.find((c) => c.homeAway === "home") ?? competitors[0]);
      return {
        id: String(event.id),
        date: new Date(time).toISOString(),
        // False while the kickoff time is still "TBD" (late-season flex games).
        timeValid: event.timeValid !== false,
        state: type.state ?? "pre",
        detail: type.shortDetail ?? type.description ?? "",
        situation: situationOf(competition),
        broadcast: broadcastOf(competition),
        line: lineOf(pregameOdds(competition.odds), away.abbr, home.abbr),
        away,
        home,
      };
    })
    .filter(Boolean)
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

// Periods in regulation; later ones are overtime (extra innings in baseball).
const REGULATION_PERIODS = { nfl: 4, nba: 4, nhl: 3, mlb: 9 };

// Team stats worth a row in a football game, in ESPN's own labels. Other
// sports show the first rows ESPN gives.
const FOOTBALL_STATS = [
  "Total Yards",
  "Passing",
  "Rushing",
  "1st Downs",
  "3rd down efficiency",
  "4th down efficiency",
  "Red Zone (Made-Att)",
  "Turnovers",
  "Sacks-Yards Lost",
  "Penalties",
  "Possession",
];
const OTHER_STATS_SHOWN = 10;
const DRIVE_PLAYS_SHOWN = 12;

const text = (value) => String(value ?? "").trim();

// ESPN still writes some links with http; its pages all answer on https.
function secureUrl(href) {
  const url = text(href).replace(/^http:\/\//, "https://");
  return url.startsWith("https://") ? url : null;
}

// The player box score: for each league, the tables to show, ESPN's groups
// that go into each, and the columns worth their space on a phone, by ESPN's
// label (or [ESPN's label, ours]). Hockey's "S" is shots; ESPN's "SOG" there
// is shootout goals.
const RETURNS = ["NO", "YDS", "AVG", "LONG", "TD"];
const BOX_SCORE = {
  nfl: [
    { title: "Passing", groups: ["passing"], columns: ["C/ATT", "YDS", "TD", "INT", ["SACKS", "SACK"], "RTG"] },
    { title: "Rushing", groups: ["rushing"], columns: ["CAR", "YDS", "AVG", "TD", "LONG"] },
    { title: "Receiving", groups: ["receiving"], columns: ["REC", ["TGTS", "TGT"], "YDS", "TD", "LONG"] },
    { title: "Fumbles", groups: ["fumbles"], columns: ["FUM", "LOST", "REC"] },
    { title: "Defense", groups: ["defensive"], columns: [["TOT", "TKL"], "SOLO", ["SACKS", "SACK"], "TFL", "PD"] },
    { title: "Interceptions", groups: ["interceptions"], columns: ["INT", "YDS", "TD"] },
    { title: "Kicking", groups: ["kicking"], columns: ["FG", "LONG", "XP", "PTS"] },
    { title: "Punting", groups: ["punting"], columns: ["NO", "AVG", ["In 20", "IN 20"], "LONG"] },
    { title: "Kick returns", groups: ["kickReturns"], columns: RETURNS },
    { title: "Punt returns", groups: ["puntReturns"], columns: RETURNS },
  ],
  nhl: [
    {
      title: "Skaters",
      groups: ["forwards", "defenses", "skaters"],
      columns: ["G", "A", "+/-", ["S", "SHOTS"], ["HT", "HITS"], ["BS", "BLK"], "TOI"],
    },
    { title: "Goalies", groups: ["goalies"], columns: ["SV", "SA", "SV%", "TOI"] },
  ],
  mlb: [
    { title: "Batting", groups: ["batting"], columns: ["AB", "R", "H", "RBI", "HR", "BB", "K", "AVG"] },
    { title: "Pitching", groups: ["pitching"], columns: ["IP", "H", "R", "ER", "BB", "K", "ERA"] },
  ],
  // ESPN gives basketball's only group no name.
  nba: [{ title: "Players", groups: [""], columns: ["MIN", "PTS", "REB", "AST", "FG", "3PT", "+/-"] }],
};

function playerOf(athlete) {
  // Football's box score has no short name, only its parts.
  const initial = text(athlete?.firstName).charAt(0);
  const name =
    text(athlete?.shortName) ||
    (initial && athlete?.lastName ? `${initial}. ${text(athlete.lastName)}` : text(athlete?.displayName));
  return { name, position: text(athlete?.position?.abbreviation) || null };
}

function boxScoreOf(league, statistics) {
  return BOX_SCORE[league]
    .map(({ title, groups, columns }) => {
      const found = (statistics ?? []).filter((g) => groups.includes(text(g.name ?? g.type)));
      const kept = columns
        .map((column) => (Array.isArray(column) ? column : [column, column]))
        .filter(([label]) => found.some((g) => g.labels?.includes(label)));
      const rows = found.flatMap((group) =>
        (group.athletes ?? [])
          .filter((entry) => !entry.didNotPlay && entry.stats?.length > 0)
          .map((entry) => ({
            ...playerOf(entry.athlete),
            values: kept.map(([label]) => {
              const value = text(entry.stats[group.labels.indexOf(label)]);
              return value === "" || value === "--" ? "–" : value;
            }),
          }))
          .filter((row) => row.name),
      );
      return { title, columns: kept.map(([, shown]) => shown), rows };
    })
    .filter((group) => group.rows.length > 0);
}

// The preview before a game, the recap after it. A finished game keeps its
// preview until the recap is written; by then it says nothing new.
function articleOf(article, state) {
  const kind = text(article?.type);
  const headline = text(article?.headline);
  const url = secureUrl(article?.links?.web?.href);
  if (!headline || !url || kind !== { pre: "Preview", post: "Recap" }[state]) {
    return null;
  }
  // ESPN cuts off the dateline but not the dash after it ("PITTSBURGH — …"),
  // and long summaries in mid-sentence.
  const summary = text(article.description).replace(/^[\s—–-]+/, "");
  return {
    kind,
    headline,
    summary: summary && !/[.!?…)"'”’]$/.test(summary) ? `${summary}…` : summary || null,
    url,
    source: text(article.source) || "ESPN",
    published: article.published ?? null,
  };
}

// One video comes with the recap (often the game's highlights reel), the rest
// separately; the reel goes first. ESPN doesn't have videos for every game,
// and drops them after some days.
const VIDEOS_SHOWN = 6;

function videosOf(summary, state) {
  if (state === "pre") {
    return [];
  }
  const lead = summary.article?.type === "Recap" ? (summary.article.video ?? []) : [];
  const videos = new Map();
  for (const video of [...lead, ...(summary.videos ?? [])]) {
    const url = secureUrl(video?.links?.web?.href);
    const headline = text(video?.headline);
    if (url && headline && !videos.has(url)) {
      videos.set(url, { headline, url, seconds: Number(video.duration) || null });
    }
  }
  const isReel = (video) => /game highlights/i.test(video.headline);
  return [...videos.values()]
    .sort((a, b) => Number(isReel(b)) - Number(isReel(a)))
    .slice(0, VIDEOS_SHOWN);
}

function periodLabels(league, count) {
  const regulation = REGULATION_PERIODS[league] ?? count;
  return Array.from({ length: count }, (_, i) => {
    if (i < regulation || league === "mlb") {
      return String(i + 1);
    }
    return i === regulation ? "OT" : `${i - regulation + 1}OT`;
  });
}

function percent(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 100) : null;
}

export async function getGameDetail(league, id) {
  const summary = await getJson(`${BASE}/${LEAGUE_PATHS[league]}/summary?event=${id}`);
  const competition = summary.header?.competitions?.[0];
  const competitors = competition?.competitors ?? [];
  if (competitors.length !== 2) {
    throw new Error("ESPN game has no teams");
  }
  const type = competition.status?.type ?? {};
  const state = type.state ?? "pre";
  const byId = new Map(competitors.map((c) => [String(c.team?.id), c]));
  const abbrOf = (teamId) => byId.get(String(teamId))?.team?.abbreviation ?? null;

  const sideOf = (homeAway) => {
    const c = competitors.find((x) => x.homeAway === homeAway);
    return {
      id: text(c?.team?.id) || null,
      abbr: c?.team?.abbreviation ?? "?",
      name: c?.team?.displayName ?? c?.team?.shortDisplayName ?? "?",
      record: c?.record?.[0]?.summary ?? null,
      score: c && state !== "pre" ? scoreOf(c) : null,
      linescores: (c?.linescores ?? []).map((l) => Number(l.displayValue ?? l.value) || 0),
      hasBall: state === "in" && c?.possession === true,
    };
  };
  const away = sideOf("away");
  const home = sideOf("home");
  const periodCount = Math.max(away.linescores.length, home.linescores.length);

  // Football: the drive under way and its latest play.
  const current = summary.drives?.current;
  const plays = current?.plays ?? [];
  const latest = plays.at(-1);
  let drive = null;
  if (current && plays.length > 0) {
    drive = {
      team: current.team?.abbreviation ?? null,
      summary: text(current.description),
      plays: plays
        .slice(-DRIVE_PLAYS_SHOWN)
        .reverse()
        .map((play) => ({
          period: play.period?.number ?? null,
          clock: text(play.clock?.displayValue),
          downDistance: text(play.start?.downDistanceText) || null,
          text: text(play.text),
        }))
        .filter((play) => play.text),
    };
  }

  let situation = null;
  if (state === "in") {
    const holder = [away, home].find((side) => side.hasBall);
    const end = latest?.end ?? {};
    const toEndzone = Number(end.yardsToEndzone);
    situation = {
      possession: holder?.abbr ?? abbrOf(end.team?.id),
      downDistance: text(end.downDistanceText) || null,
      redZone: Number.isFinite(toEndzone) && toEndzone > 0 && toEndzone <= 20,
      lastPlay: text(latest?.text) || null,
    };
    if (!situation.possession && !situation.downDistance && !situation.lastPlay) {
      situation = null;
    }
  }

  const lastChance = Array.isArray(summary.winprobability)
    ? summary.winprobability.at(-1)
    : null;
  const homeChance = percent(lastChance?.homeWinPercentage);
  const winProbability =
    state === "in" && homeChance !== null ? { home: homeChance, away: 100 - homeChance } : null;

  const scoring = (summary.scoringPlays ?? []).map((play) => ({
    period: play.period?.number ?? null,
    clock: text(play.clock?.displayValue),
    team: play.team?.abbreviation ?? abbrOf(play.team?.id),
    text: text(play.text) || text(play.type?.text),
    away: Number.isFinite(Number(play.awayScore)) ? Number(play.awayScore) : null,
    home: Number.isFinite(Number(play.homeScore)) ? Number(play.homeScore) : null,
  }));

  // Team stats, matched by label between the two teams.
  const statTeams = summary.boxscore?.teams ?? [];
  const statsFor = (homeAway) => {
    const entry =
      statTeams.find((t) => t.homeAway === homeAway) ??
      statTeams.find((t) => t.team?.abbreviation === (homeAway === "away" ? away : home).abbr);
    return new Map((entry?.statistics ?? []).map((s) => [text(s.label), text(s.displayValue)]));
  };
  const awayStats = statsFor("away");
  const homeStats = statsFor("home");
  const labels =
    league === "nfl"
      ? FOOTBALL_STATS.filter((label) => awayStats.has(label) || homeStats.has(label))
      : [...new Set([...awayStats.keys(), ...homeStats.keys()])].slice(0, OTHER_STATS_SHOWN);
  const stats = labels
    .filter(Boolean)
    .map((label) => ({ label, away: awayStats.get(label) ?? "–", home: homeStats.get(label) ?? "–" }));

  // Leaders: the top player in each category, for each team.
  const leaderTeams = new Map(
    (summary.leaders ?? []).map((entry) => [entry.team?.abbreviation, entry.leaders ?? []]),
  );
  const categories = [];
  for (const list of leaderTeams.values()) {
    for (const category of list) {
      const name = text(category.displayName);
      if (name && !categories.includes(name)) {
        categories.push(name);
      }
    }
  }
  const leaderOf = (abbr, category) => {
    const found = (leaderTeams.get(abbr) ?? []).find((c) => text(c.displayName) === category);
    const top = found?.leaders?.[0];
    const name = text(top?.athlete?.shortName ?? top?.athlete?.displayName);
    return name ? { name, value: text(top.displayValue) } : null;
  };
  const leaders = categories
    .slice(0, 5)
    .map((category) => ({
      category,
      away: leaderOf(away.abbr, category),
      home: leaderOf(home.abbr, category),
    }))
    .filter((row) => row.away || row.home);

  const boxFor = (side) =>
    boxScoreOf(
      league,
      summary.boxscore?.players?.find((t) => t.team?.abbreviation === side.abbr)?.statistics,
    );
  const box = state === "pre" ? null : { away: boxFor(away), home: boxFor(home) };

  const venue = summary.gameInfo?.venue;
  const city = [venue?.address?.city, venue?.address?.state].filter(Boolean).join(", ");

  return {
    id: String(id),
    league: league.toUpperCase(),
    state,
    detail: type.shortDetail ?? type.description ?? "",
    date: competition.date ?? null,
    venue: [text(venue?.fullName), city].filter(Boolean).join(" · ") || null,
    broadcast: broadcastOf(competition),
    away,
    home,
    periods: periodLabels(league, periodCount),
    situation,
    winProbability,
    drive: state === "in" ? drive : null,
    scoring,
    stats,
    leaders,
    box: box && (box.away.length > 0 || box.home.length > 0) ? box : null,
    article: articleOf(summary.article, state),
    videos: videosOf(summary, state),
    line: lineOf(pregameOdds(summary.pickcenter), away.abbr, home.abbr),
  };
}

// ESPN lists a team's latest 25 updates, newest first, including players now
// cleared to play ("Active"). In football those fill most of it, so players
// long on injured reserve drop off the end.
const INJURY_LIST_CAP = 25;

// Listed in this order; anything else (injured reserve) goes after these.
const INJURY_STATUSES = ["Out", "Doubtful", "Questionable", "Day-To-Day"];

export async function getTeamInjuries(league, teamId) {
  // Without a valid team ESPN answers with the whole league, 8 MB for the NFL.
  if (!/^\d+$/.test(teamId ?? "")) {
    throw new Error("Unknown team");
  }
  const data = await getJson(`${BASE}/${LEAGUE_PATHS[league]}/injuries?team=${teamId}`);
  const updates = data.injuries ?? [];
  const known = (value) => {
    const said = text(value);
    return /^not specified$/i.test(said) ? "" : said;
  };
  const order = (status) => (INJURY_STATUSES.indexOf(status) + 1 || INJURY_STATUSES.length + 1);

  const players = [];
  const notInjured = [];
  for (const update of updates) {
    const player = playerOf(update.athlete);
    const status = text(update.status);
    if (!player.name || !status || status === "Active") {
      continue;
    }
    const { type, side, detail } = update.details ?? {};
    if (/^coach's decision$/i.test(text(type))) {
      notInjured.push(player);
      continue;
    }
    // "Knee - Meniscus", "Left", "Surgery" → "Knee (meniscus, left, surgery)";
    // abbreviations ("MCL") stay in capitals.
    const [what, part] = known(type).split(" - ");
    const more = [part, known(side), known(detail)]
      .filter((word) => word && word !== what)
      .map((word) => (/[A-Z]{2}/.test(word) ? word : word.toLowerCase()))
      .join(", ");
    players.push({
      ...player,
      injury: [what, more && `(${more})`].filter(Boolean).join(" ") || null,
      status,
    });
  }
  return {
    players: players.sort((a, b) => order(a.status) - order(b.status)),
    notInjured,
    partial: updates.length >= INJURY_LIST_CAP,
  };
}

export async function getLeagueNews(league, limit = 10) {
  const news = await getJson(`${BASE}/${LEAGUE_PATHS[league]}/news?limit=${limit}`);
  return (news.articles ?? [])
    .map((article) => ({
      headline: text(article.headline),
      url: secureUrl(article.links?.web?.href),
      source: "ESPN",
      published: article.published ?? null,
    }))
    .filter((item) => item.headline && item.url)
    .slice(0, limit);
}

export async function getTeamSchedule(league, abbr) {
  const schedule = await getJson(`${BASE}/${LEAGUE_PATHS[league]}/teams/${abbr}/schedule`);
  const team = schedule.team ?? {};
  return {
    abbr: team.abbreviation ?? abbr.toUpperCase(),
    name: team.displayName ?? abbr.toUpperCase(),
    shortName: team.name ?? team.shortDisplayName ?? abbr.toUpperCase(),
    record: team.recordSummary || null,
    // ESPN shortens baseball's "NL Central" to "NL Cent".
    standing: team.standingSummary?.replace(/ Cent$/, " Central") || null,
    games: (schedule.events ?? [])
      .map((event) => describe(event, abbr))
      .filter(Boolean)
      .sort((a, b) => a.time - b.time)
      .map((described) => described.game),
  };
}

// One team's row in the standings. ESPN names each stat; display values are
// kept as shown ("W2", ".857", "-"), except hockey's record, which arrives as
// "23-10-5, 51 PTS" and loses the points (they have their own column).
function standingRow(entry) {
  const team = entry?.team;
  if (!team?.abbreviation) {
    return null;
  }
  const stats = new Map((entry.stats ?? []).map((s) => [s.name ?? s.type, s]));
  const shown = (name) => text(stats.get(name)?.displayValue).replace(/,\s*\d+ PTS$/i, "") || null;
  const value = (name) => {
    const raw = stats.get(name)?.value;
    const number = Number(raw);
    return raw !== null && raw !== undefined && raw !== "" && Number.isFinite(number) ? number : null;
  };
  return {
    abbr: team.abbreviation,
    name: team.shortDisplayName ?? team.displayName ?? team.abbreviation,
    record: shown("overall"),
    pct: shown("winPercent"),
    gamesBehind: shown("gamesBehind"),
    points: value("points"),
    gamesPlayed: value("gamesPlayed"),
    streak: shown("streak"),
    home: shown("Home"),
    road: shown("Road"),
    division: shown("vs. Div.") ?? shown("Intradivision"),
    lastTen: shown("Last Ten Games"),
    seed: value("playoffSeed"),
    clincher: shown("clincher"),
    // ESPN's own words for the code, which differ by league ("y" is a
    // division title in one, a wild card in another).
    clinched: text(stats.get("clincher")?.description) || null,
    // For ranking only; removed before the rows are returned.
    rank: {
      behind: value("gamesBehind") ?? 0,
      winPercent: value("winPercent") ?? 0,
    },
  };
}

export async function getStandings(league) {
  const data = await getJson(
    `https://site.api.espn.com/apis/v2/sports/${LEAGUE_PATHS[league]}/standings?level=3`,
  );
  // ESPN lists a division's teams in no useful order. Rank them by games
  // behind (points behind in hockey), then by win percentage (points in
  // hockey), then by playoff seed, which carries the league's tiebreakers.
  const strength = (row) => (league === "nhl" ? (row.points ?? 0) : row.rank.winPercent);
  const ranked = (rows) =>
    rows
      .sort(
        (a, b) =>
          a.rank.behind - b.rank.behind ||
          strength(b) - strength(a) ||
          (a.seed ?? 99) - (b.seed ?? 99),
      )
      .map(({ rank, ...row }) => row);

  const divisions = [];
  for (const conference of data.children ?? []) {
    for (const division of conference.children ?? []) {
      const rows = (division.standings?.entries ?? []).map(standingRow).filter(Boolean);
      if (rows.length > 0) {
        divisions.push({
          // Baseball's "National League Central" reads "NL Central".
          name: text(division.name)
            .replace(/^National League\b/, "NL")
            .replace(/^American League\b/, "AL"),
          conference: text(conference.abbreviation) || text(conference.name),
          rows: ranked(rows),
        });
      }
    }
  }
  return divisions;
}

export async function getTeam(league, abbr, now = Date.now()) {
  const path = LEAGUE_PATHS[league];
  const schedule = await getJson(`${BASE}/${path}/teams/${abbr}/schedule`);

  let games = (schedule.events ?? [])
    .map((event) => describe(event, abbr))
    .filter(Boolean)
    .sort((a, b) => a.time - b.time);

  // The schedule can lag during a game. If one is under way, or should have
  // started, take its status and score from the live scoreboard instead.
  const active = games.find(
    (g) =>
      g.state === "in" ||
      (g.state === "pre" && g.time <= now + 15 * 60 * 1000 && g.time >= now - 8 * HOUR),
  );
  if (active) {
    try {
      const scoreboard = await getJson(`${BASE}/${path}/scoreboard`);
      const fresh = (scoreboard.events ?? [])
        .filter((event) => String(event.id) === active.id)
        .map((event) => describe(event, abbr))
        .find(Boolean);
      if (fresh) {
        games = games.map((g) => (g.id === active.id ? fresh : g));
      }
    } catch {
      // Fall back to what the schedule said.
    }
  }

  const live = games.find((g) => g.state === "in") ?? null;
  const last = games.findLast((g) => g.state === "post" && g.completed) ?? null;
  let next = games.find((g) => g.state === "pre" && g.time > now - 8 * HOUR) ?? null;

  // Between season segments (e.g. before the playoff schedule is published)
  // the schedule has no upcoming game, but the team record may know of one.
  if (!next && !live) {
    try {
      const { team } = await getJson(`${BASE}/${path}/teams/${abbr}`);
      const upcoming = describe(team?.nextEvent?.[0], abbr);
      if (upcoming && upcoming.state === "pre" && upcoming.time > now) {
        next = upcoming;
      }
    } catch {
      // No next game to show.
    }
  }

  const offseason =
    !live &&
    (schedule.season?.name === "Off Season" ||
      ((!last || now - last.time > 30 * DAY) &&
        (!next || next.time - now > 21 * DAY)));

  return {
    key: `${league}:${abbr}`,
    league: league.toUpperCase(),
    name: schedule.team?.name ?? schedule.team?.displayName ?? abbr.toUpperCase(),
    fullName: schedule.team?.displayName ?? null,
    record: schedule.team?.recordSummary || null,
    offseason,
    live: live?.game ?? null,
    last: last?.game ?? null,
    next: next?.game ?? null,
  };
}
