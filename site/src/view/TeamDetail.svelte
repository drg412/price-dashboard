<!-- One team in full: its season so far, the games coming up and the results
     (each opens the game), its division's standings (each team opens its own
     page) and its latest headlines. Shown in SportsDialog. -->
<script>
  import { place } from "../lib/config.svelte.js";
  import { newsMeta, timeOfDay, weekdayDate } from "../lib/format.js";
  import GameButton from "../sports/GameButton.svelte";
  import NewsLink from "../sports/NewsLink.svelte";
  import TeamButton from "../sports/TeamButton.svelte";
  import DataTable from "./DataTable.svelte";
  import DetailSection from "./DetailSection.svelte";

  let { team, header } = $props();

  // Long seasons (hockey, baseball) show the games nearest today; a football
  // season fits whole.
  const WINDOW = 10;
  const LONG_SEASON = 20;

  // The standings columns for each league, after the team name.
  const COLUMNS = {
    NFL: [
      ["W-L-T", "record"],
      ["Pct", "pct"],
      ["GB", "gamesBehind"],
      ["Div", "division"],
      ["Strk", "streak"],
    ],
    NHL: [
      ["GP", "gamesPlayed"],
      ["W-L-OT", "record"],
      ["Pts", "points"],
      ["Strk", "streak"],
    ],
    MLB: [
      ["W-L", "record"],
      ["Pct", "pct"],
      ["GB", "gamesBehind"],
      ["L10", "lastTen"],
      ["Strk", "streak"],
    ],
    NBA: [
      ["W-L", "record"],
      ["Pct", "pct"],
      ["GB", "gamesBehind"],
      ["L10", "lastTen"],
      ["Strk", "streak"],
    ],
  };

  const long = $derived(team.games.length > LONG_SEASON);
  const upcomingAll = $derived(team.games.filter((g) => g.state !== "post"));
  const resultsAll = $derived(team.games.filter((g) => g.state === "post").reverse());
  const upcoming = $derived(long ? upcomingAll.slice(0, WINDOW) : upcomingAll);
  const results = $derived(long ? resultsAll.slice(0, WINDOW) : resultsAll);

  const own = $derived(team.division?.rows.find((row) => row.abbr === team.abbr) ?? null);
  const columns = $derived(COLUMNS[team.league] ?? COLUMNS.MLB);
  const clinchNotes = $derived([
    ...new Map(
      (team.division?.rows ?? [])
        .filter((row) => row.clincher && row.clinched)
        .map((row) => [row.clincher, row.clinched]),
    ),
  ]);

  const facts = $derived(
    [
      ["Record", team.record],
      ["Home", own?.home],
      ["Away", own?.road],
      ["In division", own?.division],
      [team.league === "NHL" ? "Points" : "", own?.points],
      ["Streak", own?.streak && own.streak !== "-" ? own.streak : ""],
      ["Last 10", own?.lastTen],
      ["Playoffs", own?.clinched],
    ].filter(([label, value]) => label && value !== null && value !== undefined && value !== ""),
  );

  const versus = (game) => `${game.home ? "vs" : "at"} ${game.opponent}`;

  function result(game) {
    if (game.teamScore === null || game.opponentScore === null) {
      return null;
    }
    const mark =
      game.teamScore === game.opponentScore ? "T" : game.teamScore > game.opponentScore ? "W" : "L";
    return { mark, score: `${game.teamScore}–${game.opponentScore}` };
  }

  // How a finished game ended, when it went past regulation: "Final/OT" → "OT",
  // "Final/SO" → "SO", baseball's "Final/10" → "10 inn."; plain "Final" → "".
  function finish(detail) {
    const extra = /^Final\/(.+)$/.exec(detail ?? "")?.[1] ?? "";
    return /^\d+$/.test(extra) ? `${extra} inn.` : extra;
  }

  function rowLabel(game) {
    const day = weekdayDate(game.date, place.timezone);
    const vs = `${game.home ? "vs" : "at"} ${game.opponentName}`;
    const outcome = result(game);
    const status =
      game.state === "post" && outcome
        ? `${{ W: "won", L: "lost", T: "tied" }[outcome.mark]} ${outcome.score}`
        : game.state === "in"
          ? `live, ${game.detail}`
          : "";
    return `${[day, vs, status].filter(Boolean).join(", ")}: open game details`;
  }
</script>

{#snippet scheduleRow(game)}
  {const outcome = $derived(game.state === "post" ? result(game) : null)}
  <li>
    <GameButton league={team.league} id={game.id} class="schedule-row" label={rowLabel(game)}>
      <span class="schedule-day">{weekdayDate(game.date, place.timezone)}</span>
      <span class="schedule-opponent">{versus(game)}</span>
      {#if game.state === "in"}
        <span class="schedule-when"><span class="live-badge">Live</span></span>
        <span class="schedule-note">{game.detail}</span>
      {:else if outcome}
        <span class="schedule-when"
          ><span class={["result", outcome.mark === "W" && "win", outcome.mark === "L" && "loss"]}
            >{outcome.mark}</span
          >{outcome.score}</span
        >
        <span class="schedule-note">{finish(game.detail)}</span>
      {:else if game.state === "post"}
        <span class="schedule-note whole">{game.detail || "Final"}</span>
      {:else}
        <span class="schedule-when"
          >{game.timeValid === false ? "TBD" : timeOfDay(game.date, place.timezone)}</span
        >
        <span class="schedule-note" title={game.broadcast ?? undefined}>{game.broadcast ?? ""}</span>
      {/if}
    </GameButton>
  </li>
{/snippet}

{@render header(team.name, [team.league, team.record, team.standing].filter(Boolean).join(" · "))}

{#if facts.length > 0}
  <DetailSection title="Season">
    <dl class="facts">
      {#each facts as [label, value]}
        <dt>{label}</dt>
        <dd>{value}</dd>
      {/each}
    </dl>
  </DetailSection>
{/if}

{#if upcoming.length > 0}
  <DetailSection title="Coming up">
    <ol class="schedule">
      {#each upcoming as game (game.id)}
        {@render scheduleRow(game)}
      {/each}
    </ol>
    {#if upcoming.length < upcomingAll.length}
      <p class="muted small">Next {upcoming.length} of {upcomingAll.length} games.</p>
    {/if}
  </DetailSection>
{/if}

{#if results.length > 0}
  <DetailSection title="Results">
    <ol class="schedule">
      {#each results as game (game.id)}
        {@render scheduleRow(game)}
      {/each}
    </ol>
    {#if results.length < resultsAll.length}
      <p class="muted small">Last {results.length} of {resultsAll.length} games.</p>
    {/if}
  </DetailSection>
{/if}

{#if team.division}
  <DetailSection title={team.division.name}>
    <DataTable
      caption={`${team.division.name} standings`}
      headings={[{ label: "Team" }, ...columns.map(([label]) => ({ label, numeric: true }))]}
    >
      {#each team.division.rows as row (row.abbr)}
        <tr class={row.abbr === team.abbr ? "is-team" : undefined}>
          <td>
            {#if row.abbr === team.abbr}
              <strong>{row.name}</strong>
            {:else}
              <TeamButton
                league={team.league}
                abbr={row.abbr}
                class="team-link"
                label={`${row.name}: open team page`}>{row.name}</TeamButton
              >
            {/if}{#if row.clincher}<span class="clinch" title={row.clinched ?? undefined}
                >{row.clincher}</span
              >{/if}
          </td>
          {#each columns as [, field]}
            <td class="num">{row[field] ?? "–"}</td>
          {/each}
        </tr>
      {/each}
    </DataTable>
    {#if clinchNotes.length > 0}
      <p class="muted small clinch-notes">
        {clinchNotes.map(([code, meaning]) => `${code}: ${meaning}`).join(" · ")}
      </p>
    {/if}
  </DetailSection>
{/if}

{#if team.news.length > 0}
  <DetailSection title="Headlines">
    <ul class="team-headlines">
      {#each team.news as item}
        <li><NewsLink {item} /><span class="news-meta">{newsMeta(item)}</span></li>
      {/each}
    </ul>
  </DetailSection>
{/if}
