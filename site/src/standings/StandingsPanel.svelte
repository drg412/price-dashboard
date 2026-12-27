<!-- What the league section's Standings and Playoffs tabs show. The section
     loads the standings, and shows this once they have arrived or failed. -->
<script>
  import { standings } from "../lib/standings.svelte.js";
  import PlayoffPicture from "./PlayoffPicture.svelte";
  import StandingsTables from "./StandingsTables.svelte";

  let { league, show } = $props();

  const divisions = $derived(standings.league === league ? standings.divisions : null);
</script>

{#if !divisions}
  <p class="muted">Standings are unavailable right now. Trying again…</p>
{:else if show === "playoffs"}
  <PlayoffPicture {league} {divisions} />
{:else}
  <StandingsTables {league} {divisions} />
{/if}
