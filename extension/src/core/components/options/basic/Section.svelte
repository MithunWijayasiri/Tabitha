<script lang="ts">
  export let title = "";
</script>

<section>
  {#if title}
    <h3 class="mb-3 font-display text-xl font-semibold leading-none text-ink">
      {title}
    </h3>
  {/if}

  <div
    class="overflow-hidden rounded-lg border border-line bg-panel shadow-[3px_3px_0_rgb(0_0_0/0.06)]"
  >
    <slot />
  </div>
</section>
