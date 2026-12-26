<script lang="ts">
  import { Row } from "@/core/components";

  export let keybind: string[];
  export let action: string;
</script>

<Row title={action}>
  <span class="flex items-center gap-2">
    {#each keybind as key, i (key)}
      <kbd class="kbd !px-2.5 !py-2 !text-sm min-w-[2.5rem] text-center"
        >{key}</kbd
      >
      {#if i + 1 !== keybind.length}
        <span class="text-sm text-ink-muted">+</span>
      {/if}
    {/each}
  </span>
</Row>
