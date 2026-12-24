<!-- The featured league: every game on a game day, league news otherwise. -->
<script>
  import { sports } from "../lib/sports.svelte.js";
  import GameTile from "./GameTile.svelte";
  import NewsTicker from "./NewsTicker.svelte";

  const featured = $derived(sports.featured);
  const title = $derived.by(() => {
    if (!featured) {
      return "\u00a0";
    }
    if (featured.games.length > 0) {
      return `${featured.league} today`;
    }
    return featured.news.length > 0 ? `${featured.league} news` : featured.league;
  });
</script>

<section class="card sports" id="league" aria-labelledby="league-title" hidden={!featured}>
  <h2 id="league-title">{title}</h2>
  <div id="league-body">
    {#if featured}
      {#if featured.games.length > 0}
        <div class="games">
          {#each featured.games as game, i (game.id ?? `game-${i}`)}
            <GameTile {game} league={featured.league} />
          {/each}
        </div>
      {:else if featured.news.length > 0}
        <NewsTicker items={featured.news} />
      {:else}
        <p class="muted">Nothing available right now.</p>
      {/if}
    {/if}
  </div>
</section>
