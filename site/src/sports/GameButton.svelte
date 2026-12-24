<!-- A button that opens a game in full, for the game tiles and team cards.
     data-game-key lets the game view return focus here when it closes. -->
<script>
  import { gameKey, openGame } from "../lib/gameView.svelte.js";

  let { league, id, class: className, label, children } = $props();
</script>

<button
  type="button"
  class={className}
  data-game-key={gameKey(league, id)}
  aria-label={label}
  onclick={() => openGame(league, id)}>{@render children()}</button
>
