<!-- A list of the week's games by day: "Coming up" (time, teams, betting
     line, TV) or "Final" (teams, scores, how the game went against the line).
     Each row opens the game in full. Rows fly to and from the cards as games
     start and finish (lib/motion.js). -->
<script>
  import { flip } from "svelte/animate";
  import { place } from "../lib/config.svelte.js";
  import { timeOfDay } from "../lib/format.js";
  import { lineText, resultText } from "../lib/lines.js";
  import { flipTiming, receive, send } from "../lib/motion.js";
  import GameButton from "./GameButton.svelte";

  let { title, days, kind, league } = $props();

  const lineOf = (game) => (kind === "final" ? resultText(game) : lineText(game));
  const label = (game) => {
    const teams =
      kind === "final"
        ? `${game.away.abbr} ${game.away.score ?? ""}, ${game.home.abbr} ${game.home.score ?? ""}`
        : `${game.away.abbr} at ${game.home.abbr}`;
    const line = lineOf(game);
    return `${teams}${line ? ` (${line})` : ""}: open game details`;
  };
</script>

{#snippet side(team, where)}
  <span class={["slate-side", where, team.winner && "winner"]}
    ><span>{team.abbr}</span><span class="slate-score">{team.score ?? "–"}</span></span
  >
{/snippet}

{#snippet row(game)}
  {#if kind === "final"}
    {@render side(game.away, "slate-away")}<span class="at">@</span>{@render side(
      game.home,
      "slate-home",
    )}<span
      class="slate-line">{lineOf(game) ?? ""}</span
    ><span class="slate-note">{game.detail && game.detail !== "Final" ? game.detail : ""}</span>
  {:else}
    <span class="slate-time"
      >{game.timeValid === false ? "TBD" : timeOfDay(game.date, place.timezone)}</span
    ><span class="slate-teams">{game.away.abbr}<span class="at">@</span>{game.home.abbr}</span
    ><span class="slate-line">{lineOf(game) ?? ""}</span><span class="slate-tv"
      >{game.broadcast ?? ""}</span
    >
  {/if}
{/snippet}

<div class={["slate", kind]}>
  <h3 class="slate-title">{title}</h3>
  {#each days as day (day.key)}
    <div class="slate-day">
      <h4 class="slate-day-label">{day.label}</h4>
      <ol class="slate-games">
        {#each day.games as game (game.id)}
          <li
            class="slate-game"
            in:receive|global={{ key: game.id }}
            out:send|global={{ key: game.id }}
            animate:flip={flipTiming}
          >
            {#if game.id}
              <GameButton {league} id={game.id} class="slate-row" label={label(game)}
                >{@render row(game)}</GameButton
              >
            {:else}
              <div class="slate-row">{@render row(game)}</div>
            {/if}
          </li>
        {/each}
      </ol>
    </div>
  {/each}
</div>
