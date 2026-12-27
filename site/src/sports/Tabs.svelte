<!-- A row of tabs. The caller keeps which one is selected and shows its panel.
     Each tab's id is prefix-id ("league-tab-games"), for the panel's
     aria-labelledby; panelId(id) names the panel a tab controls. -->
<script>
  // tabs: [[id, label]]. Anything else (aria-label…) goes on the row itself.
  let { tabs, selected, onselect, prefix, panelId, ...rest } = $props();

  // The usual keys for tabs: arrows move along them, Home and End to the ends.
  function onkeydown(event) {
    const at = tabs.findIndex(([id]) => id === selected);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) {
      return;
    }
    event.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length][0];
    onselect(next);
    document.getElementById(`${prefix}-${next}`)?.focus();
  }
</script>

<div class="tabs" role="tablist" {...rest}>
  {#each tabs as [id, label] (id)}
    <button
      type="button"
      role="tab"
      id={`${prefix}-${id}`}
      aria-selected={selected === id}
      aria-controls={panelId(id)}
      tabindex={selected === id ? 0 : -1}
      onclick={() => onselect(id)}
      {onkeydown}>{label}</button
    >
  {/each}
</div>
