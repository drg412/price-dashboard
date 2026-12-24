<!-- The featured league's week: today's games as cards, the rest of the week
     in "Coming up" and "Final" lists, and the headlines ticker at the bottom.
     Games are sorted by the page's own clock (lib/week.js), so they move to
     the cards on game day and to Final the day after, without a reload. -->
<script>
  import { flip } from "svelte/animate";
  import { place } from "../lib/config.svelte.js";
  import { flipTiming, receive, send } from "../lib/motion.js";
  import { prefs } from "../lib/prefs.svelte.js";
  import { sports } from "../lib/sports.svelte.js";
  import { arrangeWeek } from "../lib/week.js";
  import GameTile from "./GameTile.svelte";
  import NewsTicker from "./NewsTicker.svelte";
  import Slate from "./Slate.svelte";

  const featured = $derived(sports.featured);
  const week = $derived(
    featured ? arrangeWeek(featured.games, sports.now, place.timezone) : null,
  );
  const title = $derived.by(() => {
    if (!featured) {
      return "\u00a0";
    }
    if (featured.week) {
      return `${featured.league} · ${featured.week}`;
    }
    return featured.games.length > 0 ? `${featured.league} today` : `${featured.league} news`;
  });

  // League headlines, with out-of-season team news woven in when the viewer
  // chose to see team news in the ticker.
  const headlines = $derived.by(() => {
    if (!featured) {
      return [];
    }
    const league = featured.news.map((item) => ({ ...item, tag: featured.league }));
    if (prefs.teamNews !== "ticker") {
      return league;
    }
    const team = (sports.teams ?? []).flatMap((t) =>
      (t.news ?? []).map((item) => ({ ...item, tag: t.name })),
    );
    const mixed = [];
    league.forEach((item, i) => {
      mixed.push(item);
      if (i % 2 === 1 && team.length > 0) {
        mixed.push(team.shift());
      }
    });
    return [...mixed, ...team];
  });
</script>

<section class="card sports league" id="league" aria-labelledby="league-title" hidden={!featured}>
  <h2 id="league-title">{title}</h2>
  <div id="league-body" class="league-body">
    {#if week}
      {#if week.cards.length > 0}
        <div class="slate today">
          <h3 class="slate-title">Today</h3>
          <div class="games">
            {#each week.cards as game, i (game.id ?? `game-${i}`)}
              <div
                class="game-slot"
                in:receive|global={{ key: game.id }}
                out:send|global={{ key: game.id }}
                animate:flip={flipTiming}
              >
                <GameTile {game} league={featured.league} />
              </div>
            {/each}
          </div>
        </div>
      {/if}
      {#if week.upcoming.length > 0 || week.finals.length > 0}
        <div class="slates">
          {#if week.upcoming.length > 0}
            <Slate title="Coming up" days={week.upcoming} kind="upcoming" league={featured.league} />
          {/if}
          {#if week.finals.length > 0}
            <Slate title="Final" days={week.finals} kind="final" league={featured.league} />
          {/if}
        </div>
      {/if}
      {#if headlines.length > 0}
        <NewsTicker items={headlines} />
      {:else if featured.games.length === 0}
        <p class="muted">Nothing available right now.</p>
      {/if}
    {/if}
  </div>
</section>
