<!-- One game in the league section. A tap opens the game in full. A score
     that changes pops, so a touchdown catches the eye. Before kickoff it shows
     the betting line; once final, how the game went against it. -->
<script>
  import { place } from "../lib/config.svelte.js";
  import { timeOfDay } from "../lib/format.js";
  import { lineText, resultText } from "../lib/lines.js";
  import { pop } from "../lib/motion.js";
  import BallMark from "./BallMark.svelte";
  import DownLine from "./DownLine.svelte";
  import GameButton from "./GameButton.svelte";

  let { game, league } = $props();

  const situation = $derived(game.state === "in" ? game.situation : null);
  const line = $derived(
    game.state === "pre" ? lineText(game) : game.state === "post" ? resultText(game) : null,
  );
</script>

{#snippet content()}
  {#each [game.away, game.home] as side}
    {const hasBall = $derived(situation?.possession === side.abbr)}
    <span class={["game-row", side.winner && "winner", hasBall && "has-ball"]}
      ><span>{side.abbr}{#if hasBall}{" "}<BallMark />{/if}</span><span class="game-score"
        >{#key side.score}<span in:pop>{game.state === "pre" ? "" : (side.score ?? "–")}</span
          >{/key}</span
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
  {#if line}<span class="game-line">{line}</span>{/if}
{/snippet}

{#if game.id}
  <GameButton
    {league}
    id={game.id}
    class="game"
    label={`${game.away.abbr} at ${game.home.abbr}${line ? ` (${line})` : ""}: open game details`}
  >
    {@render content()}
  </GameButton>
{:else}
  <div class="game">{@render content()}</div>
{/if}
