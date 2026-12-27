<!-- Who would play whom if the season ended today: per conference, the bye,
     the first-round games, the teams still in the hunt and those out
     (worked out in lib/playoffs.js). -->
<script>
  import { eliminated, playoffPicture } from "../lib/playoffs.js";
  import { isLocalTeam } from "../lib/sports.svelte.js";
  import TeamButton from "../sports/TeamButton.svelte";
  import ClinchNotes from "./ClinchNotes.svelte";

  let { league, divisions } = $props();

  const picture = $derived(playoffPicture(league, divisions));
  const inPicture = $derived(
    divisions.flatMap((division) => division.rows).filter((row) => !eliminated(row)),
  );
</script>

{#snippet team(row)}
  <span class="seed">{row.seed}</span>
  <span class="seed-team"
    ><TeamButton {league} abbr={row.abbr} label={`${row.name}: open team page`}>{row.name}</TeamButton
    >{#if row.clincher}<span class="clinch" title={row.clinched ?? undefined}>{row.clincher}</span
      >{/if}</span
  >
  <span class="seed-record">{row.record}</span>
{/snippet}

{#snippet line(row)}
  <p class={["seed-line", isLocalTeam(league, row.abbr) && "is-team"]}>{@render team(row)}</p>
{/snippet}

{#if picture}
  <div class="standings-box">
    <p class="muted small picture-note">
      {picture.decided ? "The playoff field is set." : "If the season ended today:"}
    </p>
    <div class="picture">
      {#each picture.conferences as conference (conference.name)}
        <div>
          <h4 class="slate-title">{conference.name}</h4>
          <ul class="matchups">
            {#each conference.byes as row (row.abbr)}
              <li class="matchup">
                <p class="matchup-label">First-round bye</p>
                {@render line(row)}
              </li>
            {/each}
            {#each conference.games as game (game.home.abbr)}
              <li class="matchup">
                <p class="matchup-label">At {game.home.name}</p>
                {@render line(game.away)}
                {@render line(game.home)}
              </li>
            {/each}
          </ul>
          {#if conference.hunt.length > 0}
            <h5 class="hunt-title">In the hunt</h5>
            <ul class="hunt">
              {#each conference.hunt as { row, distance } (row.abbr)}
                <li class={["hunt-row", isLocalTeam(league, row.abbr) && "is-team"]}>
                  {@render team(row)}
                  <span class="hunt-distance">{distance}</span>
                </li>
              {/each}
            </ul>
          {/if}
          {#if conference.out.length > 0}
            <p class="muted small hunt-out">
              Out: {conference.out.map((row) => row.name).join(", ")}
            </p>
          {/if}
        </div>
      {/each}
    </div>
    <ClinchNotes rows={inPicture} />
  </div>
{:else}
  <p class="muted">The playoff picture appears once the season is under way.</p>
{/if}
