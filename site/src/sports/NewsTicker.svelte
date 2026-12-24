<!-- The headlines strip at the bottom of the league section. It scrolls at a
     constant reading speed, pauses under the mouse or keyboard focus, and can
     be dragged back and forth with a finger or the mouse. The headlines are
     repeated once so the loop has no gap; the copy is hidden from screen
     readers and the keyboard. With reduced motion it does not move by itself
     and scrolls like an ordinary list instead. -->
<script>
  import { onMount } from "svelte";
  import { timeAgo } from "../lib/format.js";
  import { reducedMotion } from "../lib/motion.js";
  import NewsLink from "./NewsLink.svelte";

  let { items } = $props();

  const SPEED = 40; // pixels per second
  const DRAG_THRESHOLD = 6; // pixels before a press counts as a drag

  let viewport;
  let track;
  let firstGroup;

  // Plain variables, not $state: they change every frame and only ever touch
  // the track's transform, so Svelte has nothing to re-render.
  let width = 0;
  let offset = 0;
  let hovered = false;
  let focused = false;
  let drag = null;
  let swallowClick = false;

  const wrap = (x) => (width > 0 ? ((x % width) + width) % width : 0);
  const meta = (item) =>
    [item.source, item.published ? timeAgo(item.published) : ""].filter(Boolean).join(" · ");

  onMount(() => {
    if (reducedMotion) {
      return;
    }
    const resize = new ResizeObserver(() => {
      width = firstGroup.offsetWidth;
      offset = wrap(offset);
    });
    resize.observe(firstGroup);

    let last = performance.now();
    let frame;
    const step = (time) => {
      // Capped so a tab coming back from the background does not jump.
      const seconds = Math.min(time - last, 100) / 1000;
      last = time;
      if (!hovered && !focused && !drag) {
        offset = wrap(offset + SPEED * seconds);
      }
      track.style.transform = `translate3d(${-offset}px, 0, 0)`;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  });

  function press(event) {
    if (reducedMotion || (event.pointerType === "mouse" && event.button !== 0)) {
      return;
    }
    drag = { id: event.pointerId, x: event.clientX, start: offset, moved: false };
  }

  function move(event) {
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    const dx = event.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > DRAG_THRESHOLD) {
      drag.moved = true;
      viewport.setPointerCapture(event.pointerId);
    }
    if (drag.moved) {
      offset = wrap(drag.start - dx);
    }
  }

  function release(event) {
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    // A drag that ends over a headline must not open it.
    swallowClick = drag.moved;
    drag = null;
  }

  function click(event) {
    if (swallowClick) {
      event.preventDefault();
      event.stopPropagation();
      swallowClick = false;
    }
  }
</script>

{#snippet headline(item, copy)}
  <span class="ticker-item"
    ><span class="ticker-tag">{item.tag}</span><NewsLink {item} tabindex={copy ? -1 : undefined} /><span
      class="ticker-meta">{meta(item)}</span
    ></span
  >
{/snippet}

<div class="ticker">
  <span class="ticker-label">Headlines</span>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="ticker-window"
    bind:this={viewport}
    onpointerdown={press}
    onpointermove={move}
    onpointerup={release}
    onpointercancel={release}
    onpointerenter={(event) => (hovered = event.pointerType === "mouse")}
    onpointerleave={() => (hovered = false)}
    onfocusin={() => (focused = true)}
    onfocusout={() => (focused = false)}
    onclickcapture={click}
    ondragstart={(event) => event.preventDefault()}
  >
    <div class="ticker-track" bind:this={track}>
      <div class="ticker-group" bind:this={firstGroup}>
        {#each items as item}{@render headline(item, false)}{/each}
      </div>
      <div class="ticker-group" aria-hidden="true">
        {#each items as item}{@render headline(item, true)}{/each}
      </div>
    </div>
  </div>
</div>
