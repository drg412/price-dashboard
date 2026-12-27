<!-- One game, one team or a league's standings in full, in a dialog over the
     page. What it shows, the address and refreshing live in
     lib/sportsView.svelte.js. -->
<script>
  import { onMount } from "svelte";
  import {
    closeView,
    onViewClosed,
    setupSportsView,
    sportsView,
  } from "../lib/sportsView.svelte.js";
  import GameDetail from "./GameDetail.svelte";
  import StandingsDetail from "./StandingsDetail.svelte";
  import TeamDetail from "./TeamDetail.svelte";

  let dialog;
  onMount(() => setupSportsView(dialog));

  const shown = $derived(sportsView.shown);

  // A click on the dimmed area outside the panel lands on the dialog itself.
  function onBackdropClick(event) {
    if (event.target === dialog) {
      dialog.close();
    }
  }
</script>

{#snippet header(title, meta)}
  <header class="detail-head">
    <div>
      <!-- tabindex -1: focus moves here when the view changes to another game
           or team, so the keyboard stays in the dialog. -->
      <h2 class="detail-title" id="sports-view-title" tabindex="-1">{title}</h2>
      {#if meta}<p class="item-meta">{meta}</p>{/if}
    </div>
    <button class="detail-close" type="button" onclick={closeView}>Close</button>
  </header>
{/snippet}

<!-- Escape already closes a dialog, so the backdrop click needs no key handler. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  class="detail"
  id="sports-view"
  aria-labelledby="sports-view-title"
  bind:this={dialog}
  onclose={onViewClosed}
  onclick={onBackdropClick}
>
  <div class={["detail-body", sportsView.loading && "is-loading"]} aria-busy={sportsView.loading}>
    {#if shown.game}
      <GameDetail game={shown.game} {header} />
    {:else if shown.team}
      <TeamDetail team={shown.team} {header} />
    {:else if shown.standings}
      <StandingsDetail standings={shown.standings} {header} />
    {:else}
      {@render header("Sports")}
      <p class="muted">{shown.message}</p>
    {/if}
  </div>
</dialog>
