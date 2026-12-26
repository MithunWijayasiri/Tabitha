<script lang="ts">
  import { Row } from "@/core/components";

  export let title: string;
  export let checked = false;
  export let description = "";
</script>

<Row {title} {description} label>
  <!-- Visually hidden rather than display:none so it keeps keyboard focus and toggling. -->
  <input
    type="checkbox"
    role="switch"
    aria-label={title}
    bind:checked
    on:change
    class="sr-only"
  />

  <span
    aria-hidden="true"
    class="before:fade relative block h-7 w-12 flex-none cursor-pointer rounded-full border-2 border-ink-faint before:absolute before:left-1 before:top-1 before:block before:h-4 before:w-4 before:rounded-full before:bg-ink-faint before:content-['']"
  ></span>
</Row>

<style>
  input:checked + span {
    border-color: hsl(var(--accent));
    background-color: hsl(var(--accent));
  }

  input:checked + span:before {
    translate: 20px 0;
    background-color: hsl(var(--accent-content));
  }

  input:focus-visible + span {
    outline: 2px solid hsl(var(--accent));
    outline-offset: 2px;
  }
</style>
