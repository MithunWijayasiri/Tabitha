<script lang="ts" generics="T extends string | boolean">
  import { createEventDispatcher } from "svelte";

  export let title: string;
  export let description = "";
  export let value: T;
  export let options: { value: T; label: string }[];

  const dispatch = createEventDispatcher<{ select: T }>();
</script>

<div class="flex items-center gap-4 border-t border-line py-3">
  <div class="min-w-0 flex-1">
    <span class="block text-sm font-medium text-ink">{title}</span>
    {#if description}
      <span class="mt-1 block text-xs text-ink-faint">{description}</span>
    {/if}
  </div>

  <div
    role="group"
    aria-label={title}
    class="inline-flex flex-none rounded border border-line bg-field p-0.5"
  >
    {#each options as option (option.value)}
      <button
        type="button"
        aria-pressed={value === option.value}
        class="rounded-sm px-3 py-1 text-xs font-semibold transition-colors {value ===
        option.value
          ? 'bg-accent text-accent-content'
          : 'text-ink-muted hover:text-ink'}"
        on:click={() => dispatch("select", option.value)}
      >
        {option.label}
      </button>
    {/each}
  </div>
</div>
