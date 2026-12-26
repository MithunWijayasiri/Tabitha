<script lang="ts">
  export let title: string;
  export let description = "";
  /** Makes the whole row the label of the control in its slot. */
  export let label = false;
  /** Puts the control under the text, for controls too wide to sit beside it. */
  export let stacked = false;
</script>

<svelte:element
  this={label ? "label" : "div"}
  class="flex gap-x-8 gap-y-3 border-t border-line px-6 py-4 first:border-t-0 {stacked
    ? 'flex-col'
    : 'items-center'}"
>
  <span class="min-w-0 flex-1">
    <span class="block text-base font-medium text-ink">{title}</span>
    {#if description}
      <span class="mt-1 block text-sm text-ink-muted">{description}</span>
    {/if}
  </span>

  <slot />
</svelte:element>
