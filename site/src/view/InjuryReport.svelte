<!-- Both teams' injury reports before a game: who, what and how likely to play.
     Healthy players the coach is sitting get one line, not a row each. -->
<script>
  import DataTable from "./DataTable.svelte";

  let { game } = $props();

  const teams = $derived([
    [game.away, game.injuries.away],
    [game.home, game.injuries.home],
  ]);
  const partial = $derived(teams.some(([, report]) => report?.partial));
  const withPosition = (player) => [player.name, player.position].filter(Boolean).join(" ");
</script>

<div class="standings-box">
  <div class="injuries">
    {#each teams as [side, report]}
      <div>
        <h4>{side.name}</h4>
        {#if !report}
          <p class="muted">Not available right now.</p>
        {:else if report.players.length === 0}
          <p class="muted">No injuries listed.</p>
        {:else}
          <DataTable
            caption={`${side.name} injuries`}
            headings={[{ label: "Player" }, { label: "Injury" }, { label: "Status" }]}
          >
            {#each report.players as player}
              <tr>
                <td
                  >{player.name}{#if player.position}{" "}<span class="player-position"
                      >{player.position}</span
                    >{/if}</td
                >
                <td>{player.injury ?? "–"}</td>
                <td>{player.status}</td>
              </tr>
            {/each}
          </DataTable>
        {/if}
        {#if report?.notInjured.length > 0}
          <p class="muted small injuries-note">
            Not playing, coach's decision: {report.notInjured.map(withPosition).join(", ")}
          </p>
        {/if}
      </div>
    {/each}
  </div>
  {#if partial}
    <p class="muted small injuries-note">
      Recent updates only: players on injured reserve for a while may not be listed.
    </p>
  {/if}
</div>
