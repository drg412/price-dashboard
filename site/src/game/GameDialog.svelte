<!-- One game in full: score, live situation, drive, scoring, betting line,
     stats, leaders.
     State and refreshing live in lib/gameView.svelte.js. -->
<script>
  import { onMount } from "svelte";
  import { place } from "../lib/config.svelte.js";
  import { gameTime } from "../lib/format.js";
  import { closeGame, gameView, onGameClosed, setupGames } from "../lib/gameView.svelte.js";
  import { favoriteText, resultText } from "../lib/lines.js";
  import BallMark from "../sports/BallMark.svelte";
  import DownLine from "../sports/DownLine.svelte";
  import DataTable from "./DataTable.svelte";
  import DetailSection from "./DetailSection.svelte";

  let dialog;
  onMount(() => setupGames(dialog));

  const game = $derived(gameView.shown.game ?? null);

  function periodName(number) {
    const label = game.periods[number - 1] ?? String(number);
    if (/OT$/.test(label)) {
      return label;
    }
    if (game.league === "MLB") {
      return `Inning ${label}`;
    }
    return game.league === "NHL" ? `P${label}` : `Q${label}`;
  }

  const startTime = (date) => gameTime({ date, timeValid: true }, place.timezone);
  const updatedAt = (iso) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: place.timezone,
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date(iso));
  const when = (...parts) => parts.filter(Boolean).join(" · ");

  const facts = $derived(
    game
      ? [
          ["Start", game.date ? startTime(game.date) : ""],
          ["Where", game.venue],
          ["TV", game.broadcast],
        ].filter(([, value]) => value)
      : [],
  );

  // The betting line as label/value rows; where it opened, when that differs.
  const lineRows = $derived.by(() => {
    const line = game?.line;
    if (!line) {
      return [];
    }
    const opened = (now, then) => (then !== null && then !== now ? ` (opened ${then})` : "");
    const spread = favoriteText(line.spread, game.away, game.home);
    const openSpread =
      line.open?.spread === null || line.open?.spread === undefined
        ? null
        : favoriteText(line.open.spread, game.away, game.home);
    const moneyline = line.moneyline
      ? [
          line.moneyline.away && `${game.away.abbr} ${line.moneyline.away}`,
          line.moneyline.home && `${game.home.abbr} ${line.moneyline.home}`,
        ]
          .filter(Boolean)
          .join(" · ")
      : "";
    return [
      ["Spread", spread ? spread + opened(spread, openSpread) : ""],
      [
        "Over/under",
        line.total === null ? "" : `${line.total}${opened(line.total, line.open?.total ?? null)}`,
      ],
      ["Moneyline", moneyline.replaceAll("-", "\u2212")],
      ["Result", resultText(game) ?? ""],
    ].filter(([, value]) => value);
  });

  // A click on the dimmed area outside the panel lands on the dialog itself.
  function onBackdropClick(event) {
    if (event.target === dialog) {
      dialog.close();
    }
  }
</script>

{#snippet header(title, meta)}
  <header class="detail-head">
    {#if meta === undefined}
      <h2 class="detail-title" id="game-title">{title}</h2>
    {:else}
      <div>
        <h2 class="detail-title" id="game-title">{title}</h2>
        <p class="item-meta">{meta}</p>
      </div>
    {/if}
    <button class="detail-close" type="button" onclick={closeGame}>Close</button>
  </header>
{/snippet}

<!-- Escape already closes a dialog, so the backdrop click needs no key handler. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  class="detail"
  id="game-detail"
  aria-labelledby="game-title"
  bind:this={dialog}
  onclose={onGameClosed}
  onclick={onBackdropClick}
>
  <div class="detail-body" id="game-body">
    {#if !game}
      {@render header("Game")}
      <p class="muted">{gameView.shown.message}</p>
    {:else}
      {@render header(
        `${game.away.abbr} at ${game.home.abbr}`,
        [game.league, game.broadcast].filter(Boolean).join(" · "),
      )}

      <div class="game-board">
        {#each [game.away, game.home] as side}
          <div class={side.hasBall ? "game-side has-ball" : "game-side"}>
            <p class="game-side-name">
              <span class="cell-main">{side.name}</span>{#if side.record}<span class="cell-sub"
                  >{side.record}</span
                >{/if}
            </p>
            <p class="game-side-score">
              {#if side.hasBall}<BallMark />{" "}{/if}{game.state === "pre"
                ? ""
                : String(side.score ?? "–")}
            </p>
          </div>
        {/each}
        <p class="game-detail-status">
          {#if game.state === "in"}<span class="live-badge">Live</span>{` ${game.detail}`}{:else if game.state === "pre"}{startTime(
              game.date,
            )}{:else}{game.detail || "Final"}{/if}
        </p>
      </div>

      {#if game.state === "in"}
        <div class="game-now">
          {#if game.situation?.downDistance}
            <DownLine situation={game.situation} class="team-down" />
          {/if}
          {#if game.situation?.lastPlay}
            <p class="game-last-play">
              <span class="cell-sub">Last play</span><span>{game.situation.lastPlay}</span>
            </p>
          {/if}
          {#if game.winProbability}
            {const chance = $derived(game.winProbability)}
            <div class="win-chance">
              <p class="win-label">
                Win chance: {game.away.abbr}
                {chance.away}% · {game.home.abbr}
                {chance.home}%
              </p>
              <div class="win-bar" aria-hidden="true">
                <span class="win-away" style:width="{chance.away}%"></span><span class="win-home"
                ></span>
              </div>
            </div>
          {/if}
          <p class="muted small">
            Updates every {game.refresh_seconds} seconds · {updatedAt(game.updated)}
          </p>
        </div>
      {/if}

      {#if game.periods.length > 0}
        <DetailSection title="Score by period">
          <DataTable
            caption="Score by period"
            headings={[
              { label: "Team" },
              ...game.periods.map((label) => ({ label, numeric: true })),
              { label: "T", numeric: true },
            ]}
          >
            {#each [game.away, game.home] as side}
              <tr>
                <td>{side.abbr}</td>
                {#each game.periods as _, i}
                  <td class="num">{String(side.linescores[i] ?? "–")}</td>
                {/each}
                <td class="num total">{game.state === "pre" ? "–" : String(side.score ?? "–")}</td>
              </tr>
            {/each}
          </DataTable>
        </DetailSection>
      {/if}

      {#if game.drive && game.drive.plays.length > 0}
        <DetailSection title="Current drive">
          <p class="muted small">
            {[game.drive.team && `${game.drive.team} drive`, game.drive.summary]
              .filter(Boolean)
              .join(": ")}
          </p>
          <ol class="plays">
            {#each game.drive.plays as play}
              {const label = $derived(
                when(play.period ? periodName(play.period) : "", play.clock, play.downDistance),
              )}
              <li>
                {#if label}<span class="cell-sub">{label}</span>{/if}<span class="play-text"
                  >{play.text}</span
                >
              </li>
            {/each}
          </ol>
        </DetailSection>
      {/if}

      {#if game.scoring.length > 0}
        <DetailSection title="Scoring">
          <ol class="plays">
            {#each game.scoring as play}
              <li>
                <span class="cell-sub"
                  >{when(play.period ? periodName(play.period) : "", play.clock, play.team)}</span
                ><span class="play-text"
                  >{play.text}{#if play.away !== null && play.home !== null}{" "}<strong
                      >{game.away.abbr} {play.away}–{play.home} {game.home.abbr}</strong
                    >{/if}</span
                >
              </li>
            {/each}
          </ol>
        </DetailSection>
      {/if}

      {#if lineRows.length > 0}
        <DetailSection title="Betting line">
          <dl class="facts">
            {#each lineRows as [label, value]}
              <dt>{label}</dt>
              <dd>{value}</dd>
            {/each}
          </dl>
          {#if game.line.provider}
            <p class="muted small line-source">Line from {game.line.provider}.</p>
          {/if}
        </DetailSection>
      {/if}

      {#if game.state !== "pre" && game.stats.length > 0}
        <DetailSection title="Team stats">
          <DataTable
            caption="Team stats"
            headings={[
              { label: "" },
              { label: game.away.abbr, numeric: true },
              { label: game.home.abbr, numeric: true },
            ]}
          >
            {#each game.stats as row}
              <tr>
                <td>{row.label}</td>
                <td class="num">{row.away}</td>
                <td class="num">{row.home}</td>
              </tr>
            {/each}
          </DataTable>
        </DetailSection>
      {/if}

      {#if game.leaders.length > 0}
        {#snippet leaderCell(leader)}
          <td>
            {#if leader}<span class="cell-main">{leader.name}</span><span class="cell-sub"
                >{leader.value}</span
              >{:else}–{/if}
          </td>
        {/snippet}
        <DetailSection title={game.state === "pre" ? "Season leaders" : "Leaders"}>
          <DataTable
            caption="Leaders"
            headings={[{ label: "" }, { label: game.away.abbr }, { label: game.home.abbr }]}
          >
            {#each game.leaders as row}
              <tr>
                <td>{row.category}</td>
                {@render leaderCell(row.away)}
                {@render leaderCell(row.home)}
              </tr>
            {/each}
          </DataTable>
        </DetailSection>
      {/if}

      {#if facts.length > 0}
        <DetailSection title="About this game">
          <dl class="facts">
            {#each facts as [label, value]}
              <dt>{label}</dt>
              <dd>{value}</dd>
            {/each}
          </dl>
        </DetailSection>
      {/if}
    {/if}
  </div>
</dialog>
