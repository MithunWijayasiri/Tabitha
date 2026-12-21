<script lang="ts">
  export let title: string | undefined | null = undefined;
  export let description: string | undefined = undefined;
</script>

<section
  class="rounded-md border border-line bg-panel px-5 py-4 shadow-[3px_3px_0_rgb(0_0_0/0.06)]"
>
  {#if title}
    <h2 class="text-base uppercase tracking-[0.06em] leading-none text-ink">
      {title}
    </h2>
  {/if}

  {#if description}
    <p class="mt-1.5 max-w-[60ch] text-xs leading-relaxed text-ink-faint">
      {description}
    </p>
  {/if}

  <div class="{title || description ? 'mt-3' : ''} flex flex-col">
    <slot />
  </div>
</section>
