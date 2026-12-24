<!-- One local team: the live game, or the last result and the next game, plus
     team news out of season. -->
<script>
  import { place } from "../lib/config.svelte.js";
  import { gameTime, shortDay } from "../lib/format.js";
  import BallMark from "./BallMark.svelte";
  import DownLine from "./DownLine.svelte";
  import GameButton from "./GameButton.svelte";
  import NewsList from "./NewsList.svelte";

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
    const won = last.teamScore > last.opponentScore;
    return { won, letter: won ? "W" : last.teamScore < last.opponentScore ? "L" : "T" };
  });
</script>

<div class="team">
  {#if team.error}
    <p><span class="team-name">{team.name}</span><span class="team-meta">{team.league}</span></p>
    <p class="team-sub">Scores unavailable</p>
  {:else}
    <p>
      <span class="team-name">{team.name}</span><span class="team-meta">{meta}</span
      >{#if team.live}<span class="live-badge">Live</span>{/if}
    </p>
    {#if team.live}
      {@const situation = team.live.situation}
      <p class="team-main">{scoreLine(team.live)} {versus(team.live)}</p>
      <p class="team-sub">{team.live.detail}</p>
      {#if situation?.possession}
        <p class="team-sub"><BallMark />{` ${situation.possession} ball`}</p>
      {/if}
      {#if situation?.downDistance}
        <DownLine {situation} class="team-down" />
      {/if}
      {#if team.live.id}
        <GameButton league={team.league} id={team.live.id} class="link-button"
          >Game details →</GameButton
        >
      {/if}
    {:else}
      {#if last}
        <p class="team-main">
          {#if result}<span class={result.won ? "win" : undefined}>{result.letter}</span>{" "}{/if}{scoreLine(
            last,
          )}
          {versus(last)}
        </p>
        <p class="team-sub">
          Last game, {shortDay(last.date, place.timezone)}{#if last.id}{" · "}<GameButton
              league={team.league}
              id={last.id}
              class="link-button">Game details →</GameButton
            >{/if}
        </p>
      {/if}
      <p class="team-sub">
        {team.next
          ? `Next: ${gameTime(team.next, place.timezone)} ${versus(team.next)}`
          : "No upcoming game scheduled"}
      </p>
      {#if Array.isArray(team.news) && team.news.length > 0}
        <NewsList items={team.news} />
      {/if}
    {/if}
  {/if}
</div>
