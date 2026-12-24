<!-- "2nd & 1 at DET 20", highlighted inside the red zone. -->
<script>
  let { situation, class: className, tag = "p" } = $props();
</script>

<svelte:element
  this={tag}
  class={[className, situation.redZone && "red-zone"]}
  title={situation.redZone ? "Red zone" : undefined}>{situation.downDistance}</svelte:element
>
