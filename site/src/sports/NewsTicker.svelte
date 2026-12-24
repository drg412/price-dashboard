<!-- A strip of headlines that scrolls sideways. The headlines are repeated once
     so the loop has no gap; the copy is hidden from screen readers and the
     keyboard. Svelte keeps the strip in place when the headlines update, so a
     refresh does not restart the scroll. -->
<script>
  import NewsLink from "./NewsLink.svelte";

  let { items } = $props();

  // Constant reading speed whatever the number of headlines.
  const seconds = $derived(
    Math.max(30, Math.round(items.reduce((sum, item) => sum + item.headline.length + 4, 0) / 6)),
  );
</script>

<div class="ticker">
  <div class="ticker-track" style:animation-duration="{seconds}s">
    <div class="ticker-group">
      {#each items as item}<NewsLink {item} />{/each}
    </div>
    <div class="ticker-group" aria-hidden="true">
      {#each items as item}<NewsLink {item} tabindex={-1} />{/each}
    </div>
  </div>
</div>
