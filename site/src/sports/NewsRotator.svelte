<!-- A team's latest headlines on one line, one at a time: each shows for a few
     seconds, then fades into the next. A long one is cut short with "…"; the
     mouse shows it in full, with its source and age. It holds still under the
     mouse or keyboard focus, and the "1/3 ›" button steps through by hand.
     With reduced motion it never changes by itself. All headlines share one
     grid cell, so they cross-fade in place. -->
<script>
  import { newsMeta } from "../lib/format.js";
  import { reducedMotion } from "../lib/motion.js";
  import NewsLink from "./NewsLink.svelte";

  let { items } = $props();

  const SHOW_MS = 6000; // how long each headline stays

  let index = $state(0);
  let hovered = $state(false);
  let focused = $state(false);
  let restarts = $state(0); // bumped by the button, so the next change waits a full interval

  const current = $derived(items.length > 0 ? index % items.length : 0);

  $effect(() => {
    void restarts;
    if (reducedMotion || items.length < 2 || hovered || focused) {
      return;
    }
    const timer = setInterval(() => {
      if (!document.hidden) {
        index = (index + 1) % items.length;
      }
    }, SHOW_MS);
    return () => clearInterval(timer);
  });

  function next() {
    index = (current + 1) % items.length;
    restarts += 1;
  }

  // Only keyboard focus holds it still: a tap on the button also focuses it,
  // and that should not stop the rotation for good.
  function focusIn(event) {
    focused = event.target.matches(":focus-visible");
  }

  function focusOut(event) {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      focused = false;
    }
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="rotator"
  onpointerenter={(event) => (hovered = event.pointerType === "mouse")}
  onpointerleave={() => (hovered = false)}
  onfocusin={focusIn}
  onfocusout={focusOut}
>
  <div class="rotator-stack">
    {#each items as item, i}
      <!-- Hidden ones are visibility: hidden, so neither the keyboard nor a
           screen reader lands on them. -->
      {const meta = $derived(newsMeta(item))}
      <p class={["rotator-item", i === current && "shown"]}>
        <NewsLink {item} title={meta ? `${item.headline} (${meta})` : item.headline} />
      </p>
    {/each}
  </div>
  {#if items.length > 1}
    <button
      type="button"
      class="rotator-next"
      onclick={next}
      aria-label={`Next headline (showing ${current + 1} of ${items.length})`}
      >{current + 1}/{items.length} ›</button
    >
  {/if}
</div>
