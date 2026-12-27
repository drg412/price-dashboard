<!-- What the small letters beside team names mean, in ESPN's own words; only
     the ones in use. -->
<script>
  let { rows } = $props();

  const notes = $derived([
    ...new Map(
      rows
        .filter((row) => row.clincher && row.clinched)
        .map((row) => [row.clincher, `${row.clincher}: ${row.clinched}`]),
    ).values(),
  ]);
</script>

{#if notes.length > 0}
  <p class="muted small clinch-notes">{notes.join(" · ")}</p>
{/if}
