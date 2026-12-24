<!-- The local teams (TEAMS in wrangler.jsonc). -->
<script>
  import { sports } from "../lib/sports.svelte.js";
  import TeamCard from "./TeamCard.svelte";
</script>

<section class="card sports local" aria-label="Local sports">
  <h2>Local sports</h2>
  <div class="teams" id="sports-teams">
    {#if sports.teams?.length > 0}
      {#each sports.teams as team, i (team.key ?? `team-${i}`)}
        <TeamCard {team} />
      {/each}
    {:else if sports.failed}
      <p class="muted">Sports unavailable.</p>
    {:else if sports.teams}
      <p class="muted">No teams configured.</p>
    {:else}
      <p class="muted">Loading…</p>
    {/if}
  </div>
</section>
