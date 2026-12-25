<script>
  let { title, children } = $props();
</script>

<section class="detail-section">
  <h3>{title}</h3>
  {@render children()}
</section>
