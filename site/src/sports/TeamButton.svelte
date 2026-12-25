<!-- A team name that opens the team's page. data-view lets the view return
     focus here when it closes. -->
<script>
  import { openTeam, viewKey } from "../lib/sportsView.svelte.js";

  let { league, abbr, class: className, label, children } = $props();
</script>

<button
  type="button"
  class={["team-button", className]}
  data-view={viewKey("team", league, abbr)}
  aria-label={label}
  onclick={(event) => openTeam(league, abbr, event.currentTarget)}>{@render children()}</button
>
