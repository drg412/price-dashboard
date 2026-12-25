<!-- A table with a hidden caption for screen readers; the rows come from the
     caller. headings: [{ label, numeric }]. -->
<script>
  let { caption, headings, children } = $props();
</script>

<div class="table-wrap">
  <table class="data-table">
    <caption class="visually-hidden">{caption}</caption>
    <thead>
      <tr>
        {#each headings as heading}
          <th scope="col" class={heading.numeric ? "num" : undefined}>{heading.label}</th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {@render children()}
    </tbody>
  </table>
</div>
