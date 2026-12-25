<!-- One local team in about three short lines: name (which opens the team's
     page) and record, then the live
     game or the last result, then the next game. Out of season, the team's
     headlines take turns underneath (NewsRotator). -->
<script>
  import { place } from "../lib/config.svelte.js";
  import { gameTime, shortDay } from "../lib/format.js";
  import { favoriteText } from "../lib/lines.js";
  import { sports } from "../lib/sports.svelte.js";
  import BallMark from "./BallMark.svelte";
  import DownLine from "./DownLine.svelte";
  import GameButton from "./GameButton.svelte";
  import NewsRotator from "./NewsRotator.svelte";
  import TeamButton from "./TeamButton.svelte";

  let { team } = $props();

  const versus = (game) => `${game.home ? "vs" : "at"} ${game.opponent}`;
  const scoreLine = (game) => `${game.teamScore ?? "–"}–${game.opponentScore ?? "–"}`;

  const meta = $derived(
    [team.league, team.offseason ? "Off-season" : team.record].filter(Boolean).join(" · "),
  );
  const last = $derived(team.last && !team.offseason ? team.last : null);
  const result = $derived.by(() => {
    if (!last || last.teamScore === null || last.opponentScore === null) {
      return null;
    }
    if (last.teamScore === last.opponentScore) {
      return "T";
    }
    return last.teamScore > last.opponentScore ? "W" : "L";
  });
  // The next game's betting line, when that game is in the league section's
  // list (the NFL week); the team schedule itself carries no lines.
  const nextLine = $derived.by(() => {
    const next = team.next;
    if (!next?.id || sports.featured?.league !== team.league) {
      return null;
    }
    const game = sports.featured.games?.find((g) => g.id === next.id);
    return game?.line ? favoriteText(game.line.spread, game.away, game.home) : null;
  });
  const news = $derived(Array.isArray(team.news) ? team.news : []);
  // team.key is "nfl:pit"; the team page needs the "pit".
  const teamAbbr = $derived(String(team.key ?? "").split(":")[1] ?? "");
</script>

<div class="team">
  <p class="team-head">
    {#if teamAbbr}<TeamButton
        league={team.league}
        abbr={teamAbbr}
        class="team-name"
        label={`${team.name}: open team page`}>{team.name}</TeamButton
      >{:else}<span class="team-name">{team.name}</span>{/if}<span class="team-meta"
      >{team.error ? team.league : meta}</span
    >{#if team.live}<span class="live-badge">Live</span>{/if}
  </p>

  {#if team.error}
    <p class="team-sub">Scores unavailable</p>
  {:else if team.live}
    {const situation = $derived(team.live.situation)}
    <p class="team-main">
      {scoreLine(team.live)}
      {versus(team.live)}<span class="team-clock">{team.live.detail}</span>
    </p>
    {#if situation?.possession || situation?.downDistance}
      <p class="team-sub team-situation">
        {#if situation.possession}<BallMark />{` ${situation.possession}`}{/if}{#if situation.possession && situation.downDistance}{" · "}{/if}{#if situation.downDistance}<DownLine
            {situation}
            class="team-down"
            tag="span"
          />{/if}
      </p>
    {/if}
    {#if team.live.id}
      <p class="team-sub">
        <GameButton league={team.league} id={team.live.id} class="link-button"
          >Game details →</GameButton
        >
      </p>
    {/if}
  {:else}
    {#if last}
      <p class="team-sub">
        {#if result}<span class={["result", result === "W" && "win", result === "L" && "loss"]}
            >{result}</span
          >{/if}{scoreLine(last)}
        {versus(last)} · {shortDay(last.date, place.timezone)}{#if last.id}{" · "}<GameButton
            league={team.league}
            id={last.id}
            class="link-button">Details →</GameButton
          >{/if}
      </p>
    {/if}
    <p class="team-sub">
      {team.next
        ? `Next: ${gameTime(team.next, place.timezone)} ${versus(team.next)}${nextLine ? ` · ${nextLine}` : ""}`
        : "No upcoming game scheduled"}
    </p>
    {#if news.length > 0}
      <NewsRotator items={news} />
    {/if}
  {/if}
</div>
