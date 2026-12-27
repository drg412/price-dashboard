<!-- Every division in a league, grouped by conference. Lays out by its own
     width: four divisions across, the conferences side by side, or one
     column (.standings in style.css). -->
<script>
  import ClinchNotes from "./ClinchNotes.svelte";
  import DivisionTable from "./DivisionTable.svelte";

  let { league, divisions } = $props();

  const conferences = $derived([...new Set(divisions.map((division) => division.conference))]);
</script>

<div class="standings-box">
  <div class="standings">
    {#each conferences as conference (conference)}
      <div class="standings-conference">
        {#each divisions.filter((d) => d.conference === conference) as division (division.name)}
          <div>
            <h4 class="slate-title">{division.name}</h4>
            <DivisionTable {league} {division} compact />
          </div>
        {/each}
      </div>
    {/each}
  </div>
  <ClinchNotes rows={divisions.flatMap((division) => division.rows)} />
</div>
