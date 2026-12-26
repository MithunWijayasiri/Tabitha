<script lang="ts">
  import { fade } from "svelte/transition";

  export let title: string;

  export let x: number;
  export let y: number;

  export let delay = 600;
  export let duration = 100;

  export let translate: { X: number; Y: number };
</script>

<div
  inert
  role="tooltip"
  style="position:absolute;top:{y}px;left:{x}px;translate:{translate.X}% {translate.Y}%"
  in:fade|global={{ delay, duration }}
>
  {title}
</div>

<style lang="postcss">
  div {
    @apply pointer-events-none select-none whitespace-nowrap rounded border border-keyline/20 bg-tooltip px-2 py-1 text-xs font-medium text-tooltip-content shadow-sm;
  }
</style>
