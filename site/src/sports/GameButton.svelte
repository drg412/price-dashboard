<!-- A button that opens a game in full, for the game tiles, team cards and
     team pages. data-view lets the view return focus here when it closes. -->
<script>
  import { openGame, viewKey } from "../lib/sportsView.svelte.js";

  let { league, id, class: className, label, children } = $props();
</script>

<button
  type="button"
  class={className}
  data-view={viewKey("game", league, id)}
  aria-label={label}
  onclick={(event) => openGame(league, id, event.currentTarget)}>{@render children()}</button
>
