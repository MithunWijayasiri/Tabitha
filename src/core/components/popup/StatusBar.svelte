<script lang="ts">
  import type { UiNotification } from "@/core/types";
  import { onDestroy } from "svelte";
  import { fly } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  import { currentSessionSaved, notification } from "@/core/state";
  import { runCommand } from "@/core/commands";

  let toast: UiNotification | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  $: show($notification);

  function show(detail: UiNotification | undefined) {
    clearTimeout(timer);
    toast = detail;
    if (!detail) return;
    timer = setTimeout(() => (toast = undefined), detail.duration ?? 4000);
  }

  onDestroy(() => clearTimeout(timer));

  $: message = toast;

  $: dot =
    message?.type === "success"
      ? "bg-success"
      : message?.type === "warning"
        ? "bg-ochre"
        : message?.type === "error"
          ? "bg-danger"
          : "bg-accent";
</script>

<footer
  class="flex flex-none items-center gap-1.5 border-t border-line bg-panel px-4 py-1.5"
>
  <button
    type="button"
    class="flex items-center gap-1.5 rounded px-1 py-0.5 -ml-1 hover:bg-panel-alt"
    on:click={() => runCommand("palette")}
  >
    <kbd class="kbd">Ctrl</kbd>
    <kbd class="kbd">K</kbd>
    <span class="label ml-1">Command palette</span>
  </button>

  <div
    class="ml-auto flex min-w-0 items-center pl-4"
    role={message?.type === "error" ? "alert" : "status"}
    aria-live={message?.type === "error" ? "assertive" : "polite"}
  >
    {#if message}
      {#key message}
        <div
          class="flex min-w-0 items-center gap-2"
          in:fly|global={{ y: 6, duration: 160, easing: cubicOut }}
        >
          <span
            aria-hidden="true"
            class="h-[7px] w-[7px] flex-none rounded-full {dot}"
          ></span>
          <span class="flex-none text-xs font-semibold text-ink"
            >{message.msg}</span
          >
          {#if message.detail}
            <span class="truncate text-[11px] text-ink-muted"
              >{message.detail}</span
            >
          {/if}
          {#if message.action}
            <button
              type="button"
              class="flex-none rounded bg-accent-soft px-2 py-0.5 text-[11px] font-semibold leading-none text-accent transition-colors hover:bg-accent hover:text-accent-content"
              on:click={() => {
                const run = message?.action?.run;
                toast = undefined;
                clearTimeout(timer);
                run?.();
              }}
            >
              {message.action.label}
            </button>
          {/if}
        </div>
      {/key}
    {:else if $currentSessionSaved}
      <p class="flex min-w-0 items-center gap-1.5 text-xs text-ink-faint">
        <span
          aria-hidden="true"
          class="h-1.5 w-1.5 flex-none rounded-full bg-accent/70"
        ></span>
        <span class="truncate">Change a tab before saving again</span>
      </p>
    {/if}
  </div>
</footer>
