<!-- Every player's numbers, one team at a time: a table per group (Passing,
     Rushing… or Skaters, Goalies), as the Worker chose them for the sport.
     Opens on the local team when it is playing. -->
<script>
  import { isLocalTeam } from "../lib/sports.svelte.js";
  import Tabs from "../sports/Tabs.svelte";
  import DataTable from "./DataTable.svelte";

  let { game } = $props();

  let picked = $state(null);
  const side = $derived(picked ?? (isLocalTeam(game.league, game.home.abbr) ? "home" : "away"));
</script>

<div class="box-score">
  <Tabs
    tabs={[
      ["away", game.away.abbr],
      ["home", game.home.abbr],
    ]}
    selected={side}
    onselect={(id) => (picked = id)}
    prefix="box-tab"
    panelId={() => "box-panel"}
    aria-label="Team"
  />
  <div id="box-panel" class="box-tables" role="tabpanel" aria-labelledby={`box-tab-${side}`}>
    {#each game.box[side] as group (group.title)}
      <DataTable
        caption={`${game[side].name}: ${group.title}`}
        headings={[
          { label: group.title },
          ...group.columns.map((label) => ({ label, numeric: true })),
        ]}
      >
        {#each group.rows as row}
          <tr>
            <td
              >{row.name}{#if row.position}{" "}<span class="player-position">{row.position}</span
                >{/if}</td
            >
            {#each row.values as value}
              <td class="num">{value}</td>
            {/each}
          </tr>
        {/each}
      </DataTable>
    {:else}
      <p class="muted">Nothing yet for {game[side].name}.</p>
    {/each}
  </div>
</div>
