<!-- One division's standings; each team opens its own page. On a team's page
     (current), that team stands out and is not a link; elsewhere the local
     teams stand out. compact leaves out the columns that matter least, for
     several divisions side by side. -->
<script>
  import { isLocalTeam } from "../lib/sports.svelte.js";
  import TeamButton from "../sports/TeamButton.svelte";
  import DataTable from "../view/DataTable.svelte";

  let { league, division, current = null, compact = false } = $props();

  // The columns for each league, after the team name.
  const PERCENT_LEAGUE = [
    ["W-L", "record"],
    ["Pct", "pct"],
    ["GB", "gamesBehind"],
    ["L10", "lastTen"],
    ["Strk", "streak"],
  ];
  const COLUMNS = {
    NFL: [
      ["W-L-T", "record"],
      ["Pct", "pct"],
      ["GB", "gamesBehind"],
      ["Div", "division"],
      ["Strk", "streak"],
    ],
    NHL: [
      ["GP", "gamesPlayed"],
      ["W-L-OT", "record"],
      ["Pts", "points"],
      ["Strk", "streak"],
    ],
    MLB: PERCENT_LEAGUE,
    NBA: PERCENT_LEAGUE,
  };
  const NOT_COMPACT = new Set(["pct", "lastTen"]);

  const columns = $derived(
    (COLUMNS[league] ?? PERCENT_LEAGUE).filter(([, field]) => !compact || !NOT_COMPACT.has(field)),
  );
  const standsOut = (row) => (current ? row.abbr === current : isLocalTeam(league, row.abbr));
</script>

<DataTable
  caption={`${division.name} standings`}
  headings={[{ label: "Team" }, ...columns.map(([label]) => ({ label, numeric: true }))]}
>
  {#each division.rows as row (row.abbr)}
    <tr class={standsOut(row) ? "is-team" : undefined}>
      <td>
        {#if row.abbr === current}
          <strong>{row.name}</strong>
        {:else}
          <TeamButton {league} abbr={row.abbr} label={`${row.name}: open team page`}
            >{row.name}</TeamButton
          >
        {/if}{#if row.clincher}<span class="clinch" title={row.clinched ?? undefined}
            >{row.clincher}</span
          >{/if}
      </td>
      {#each columns as [, field]}
        <td class="num">{row[field] ?? "–"}</td>
      {/each}
    </tr>
  {/each}
</DataTable>
