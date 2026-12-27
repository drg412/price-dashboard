<!-- The featured league's week: today's games as cards, the rest of the week
     in "Coming up" and "Final" lists, and the headlines ticker at the bottom.
     Games are sorted by the page's own clock (lib/week.js), so they move to
     the cards on game day and to Final the day after, without a reload.

     TRIAL (Step 2e): the standings can be seen two ways, in tabs here and in
     the full view ("Full view →"), until the owner picks one. -->
<script>
  import { flip } from "svelte/animate";
  import { place } from "../lib/config.svelte.js";
  import { flipTiming, receive, send } from "../lib/motion.js";
  import { hasPlayoffPicture } from "../lib/playoffs.js";
  import { sports } from "../lib/sports.svelte.js";
  import { openStandings, viewKey } from "../lib/sportsView.svelte.js";
  import { arrangeWeek } from "../lib/week.js";
  import StandingsPanel from "../standings/StandingsPanel.svelte";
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

  const headlines = $derived(featured?.news ?? []);

  // Out of season there are no games and nothing to switch between.
  const league = $derived(featured?.league);
  const tabs = $derived(
    featured && featured.games.length > 0
      ? [
          ["games", "Games"],
          ["standings", "Standings"],
          ...(hasPlayoffPicture(league) ? [["playoffs", "Playoffs"]] : []),
        ]
      : [],
  );
  let chosen = $state("games");
  const tab = $derived(tabs.some(([id]) => id === chosen) ? chosen : "games");

  // The usual keys for tabs: arrows move along them, Home and End to the ends.
  function onTabKey(event) {
    const at = tabs.findIndex(([id]) => id === tab);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) {
      return;
    }
    event.preventDefault();
    chosen = tabs[(to + tabs.length) % tabs.length][0];
    document.getElementById(`league-tab-${chosen}`)?.focus();
  }
</script>

<section class="card sports league" id="league" aria-labelledby="league-title" hidden={!featured}>
  <div class="league-head">
    <h2 id="league-title">{title}</h2>
    {#if tabs.length > 0}
      <div class="tabs" role="tablist" aria-labelledby="league-title">
        {#each tabs as [id, label] (id)}
          <button
            type="button"
            role="tab"
            id={`league-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={id === "games" ? "league-games" : "league-standings"}
            tabindex={tab === id ? 0 : -1}
            onclick={() => (chosen = id)}
            onkeydown={onTabKey}>{label}</button
          >
        {/each}
      </div>
      <button
        type="button"
        class="link-button full-view"
        data-view={viewKey("standings", league)}
        aria-label={`${league} standings and playoff picture: open full view`}
        onclick={(event) => openStandings(league, event.currentTarget)}>Full view →</button
      >
    {/if}
  </div>
  <div id="league-body" class="league-body">
    {#if week}
      {#if featured.games.length > 0}
        <!-- Hidden, not removed, on the other tabs: taking the games out and
             putting them back would play all their fly-in animations. -->
        <div
          class="league-panel"
          id="league-games"
          role="tabpanel"
          aria-labelledby="league-tab-games"
          hidden={tab !== "games"}
        >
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
        </div>
        {#if tab !== "games"}
          <div id="league-standings" role="tabpanel" aria-labelledby={`league-tab-${tab}`}>
            <StandingsPanel {league} show={tab} />
          </div>
        {/if}
      {/if}
      {#if headlines.length > 0}
        <NewsTicker items={headlines} />
      {:else if featured.games.length === 0}
        <p class="muted">Nothing available right now.</p>
      {/if}
    {/if}
  </div>
</section>
