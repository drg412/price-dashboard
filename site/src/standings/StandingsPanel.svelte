<!-- What the league section's Standings and Playoffs tabs show. It exists only
     while one of them is open, and loads the standings then. -->
<script>
  import { followStandings, standings } from "../lib/standings.svelte.js";
  import PlayoffPicture from "./PlayoffPicture.svelte";
  import StandingsTables from "./StandingsTables.svelte";

  let { league, show } = $props();

  $effect(() => followStandings(league));

  const divisions = $derived(standings.league === league ? standings.divisions : null);
</script>

{#if divisions}
  {#if show === "playoffs"}
    <PlayoffPicture {league} {divisions} />
  {:else}
    <StandingsTables {league} {divisions} />
  {/if}
{:else}
  <p class="muted">
    {standings.failed ? "Standings are unavailable right now. Trying again…" : "Loading…"}
  </p>
{/if}
