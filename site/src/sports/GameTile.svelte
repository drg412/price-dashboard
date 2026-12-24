<!-- One game in the league section. A tap opens the game in full. -->
<script>
  import { place } from "../lib/config.svelte.js";
  import { timeOfDay } from "../lib/format.js";
  import BallMark from "./BallMark.svelte";
  import DownLine from "./DownLine.svelte";
  import GameButton from "./GameButton.svelte";

  let { game, league } = $props();

  const situation = $derived(game.state === "in" ? game.situation : null);
</script>

{#snippet content()}
  {#each [game.away, game.home] as side}
    {@const hasBall = situation?.possession === side.abbr}
    <span class={["game-row", side.winner && "winner", hasBall && "has-ball"]}
      ><span>{side.abbr}{#if hasBall}{" "}<BallMark />{/if}</span><span
        >{game.state === "pre" ? "" : (side.score ?? "–")}</span
      ></span
    >
  {/each}
  {#if situation?.downDistance}
    <DownLine {situation} class="game-down" tag="span" />
  {/if}
  <span class="game-status"
    >{#if game.state === "in"}<span class="live-badge">Live</span>{` ${game.detail}`}{:else if game.state === "pre"}{timeOfDay(
        game.date,
        place.timezone,
      )}{#if game.broadcast}<span class="game-tv">{game.broadcast}</span>{/if}{:else}{game.detail ||
        "Final"}{/if}</span
  >
{/snippet}

{#if game.id}
  <GameButton
    {league}
    id={game.id}
    class="game"
    label={`${game.away.abbr} at ${game.home.abbr}: open game details`}
  >
    {@render content()}
  </GameButton>
{:else}
  <div class="game">{@render content()}</div>
{/if}
