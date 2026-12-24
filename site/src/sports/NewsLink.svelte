<!-- Headlines come from outside feeds: Svelte inserts them as text, never as
     HTML, and only https addresses become links. -->
<script>
  let { item, tabindex, title } = $props();

  const safe = $derived(typeof item.url === "string" && item.url.startsWith("https://"));
</script>

<a
  href={safe ? item.url : undefined}
  target={safe ? "_blank" : undefined}
  rel={safe ? "noopener noreferrer" : undefined}
  {tabindex}
  {title}>{item.headline}</a
>
