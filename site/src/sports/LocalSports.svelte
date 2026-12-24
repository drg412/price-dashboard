<!-- The local teams (TEAMS in wrangler.jsonc). -->
<script>
  import { prefs, setTeamNews } from "../lib/prefs.svelte.js";
  import { sports } from "../lib/sports.svelte.js";
  import TeamCard from "./TeamCard.svelte";

  const hasNews = $derived((sports.teams ?? []).some((team) => team.news?.length > 0));
</script>

<section class="card sports local" aria-label="Local sports">
  <div class="section-head">
    <h2>Local sports</h2>
    {#if hasNews}
      <!-- Temporary, while choosing where team news goes. -->
      <div class="try-switch" role="group" aria-label="Where team news goes (trying out)">
        <span class="try-label">Team news</span>
        <button
          type="button"
          aria-pressed={prefs.teamNews === "toggle"}
          onclick={() => setTeamNews("toggle")}>On team</button
        ><button
          type="button"
          aria-pressed={prefs.teamNews === "ticker"}
          onclick={() => setTeamNews("ticker")}>In ticker</button
        >
      </div>
    {/if}
  </div>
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
