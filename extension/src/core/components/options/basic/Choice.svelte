<script lang="ts" generics="T extends string | boolean">
  import { createEventDispatcher } from "svelte";
  import { Row } from "@/core/components";

  export let title: string;
  export let description = "";
  export let value: T;
  export let options: { value: T; label: string }[];

  const dispatch = createEventDispatcher<{ select: T }>();
</script>

<Row {title} {description}>
  <div
    role="group"
    aria-label={title}
    class="inline-flex h-10 flex-none rounded-md border border-line bg-field p-1"
  >
    {#each options as option (option.value)}
      <button
        type="button"
        aria-pressed={value === option.value}
        class="rounded px-4 text-sm font-semibold transition-colors {value ===
        option.value
          ? 'bg-accent text-accent-content'
          : 'text-ink-muted hover:text-ink'}"
        on:click={() => dispatch("select", option.value)}
      >
        {option.label}
      </button>
    {/each}
  </div>
</Row>
