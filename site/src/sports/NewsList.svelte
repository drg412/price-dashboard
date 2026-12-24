<!-- A team's latest headlines, shown out of season. -->
<script>
  import { timeAgo } from "../lib/format.js";
  import NewsLink from "./NewsLink.svelte";

  let { items } = $props();

  const meta = (item) =>
    [item.source, item.published ? timeAgo(item.published) : ""].filter(Boolean).join(" · ");
</script>

<ul class="news">
  {#each items as item}
    <li><NewsLink {item} /><span class="news-meta">{meta(item)}</span></li>
  {/each}
</ul>
