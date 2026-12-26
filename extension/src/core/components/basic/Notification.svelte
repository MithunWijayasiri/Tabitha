<script lang="ts">
  import type { UiNotification } from "@/core/types";
  import { fly } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  import { IconButton } from "@/core/components";

  let { detail }: { detail: UiNotification | undefined } = $props();

  let hidden = $state(false);
  let paused = $state(false);
  let duration = $state(4000);
  let remaining = 4000;
  let startedAt = 0;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  let show = $derived(!!detail && !hidden);

  let dot = $derived(
    detail?.type === "success"
      ? "bg-success"
      : detail?.type === "warning"
        ? "bg-ochre"
        : detail?.type === "error"
          ? "bg-danger"
          : "bg-accent",
  );

  function startTimer(ms: number) {
    clearTimeout(hideTimer);
    startedAt = Date.now();
    hideTimer = setTimeout(() => {
      hidden = true;
    }, ms);
  }

  function dismiss() {
    clearTimeout(hideTimer);
    hidden = true;
  }

  function pause() {
    if (hidden || paused) return;
    paused = true;
    clearTimeout(hideTimer);
    remaining = Math.max(0, remaining - (Date.now() - startedAt));
  }

  function resume() {
    if (hidden || !paused) return;
    paused = false;
    startTimer(remaining);
  }

  $effect(() => {
    if (!detail) return;

    hidden = false;
    paused = false;
    duration = detail.duration ?? 4000;
    remaining = duration;
    startTimer(remaining);

    return () => clearTimeout(hideTimer);
  });
</script>

{#if show && detail}
  <div class="pointer-events-none fixed bottom-5 right-5 z-40">
    {#key detail}
      <div
        role={detail.type === "error" ? "alert" : "status"}
        aria-live={detail.type === "error" ? "assertive" : "polite"}
        onmouseenter={pause}
        onmouseleave={resume}
        in:fly|global={{ y: 8, duration: 160, easing: cubicOut }}
        out:fly|global={{ y: 6, duration: 130, easing: cubicOut }}
        class="pointer-events-auto relative flex w-max max-w-[min(26rem,calc(100vw-2rem))] items-center gap-2 overflow-hidden rounded-lg border border-line bg-panel px-3 py-2 text-ink shadow-[0_8px_24px_-6px_rgb(0_0_0/0.22),0_2px_6px_-2px_rgb(0_0_0/0.12)]"
      >
        <span
          aria-hidden="true"
          class="h-[7px] w-[7px] flex-none rounded-full {dot}"
        ></span>

        <div class="min-w-0 flex-1 leading-snug">
          <p class="text-xs font-semibold text-ink">{detail.msg}</p>
          {#if detail.detail}
            <p class="truncate text-[11px] text-ink-muted">{detail.detail}</p>
          {/if}
        </div>

        {#if detail.action}
          <button
            type="button"
            class="flex-none rounded bg-accent-soft px-2 py-0.5 text-[11px] font-semibold leading-none text-accent transition-colors hover:bg-accent hover:text-accent-content"
            onclick={() => {
              const run = detail.action?.run;
              dismiss();
              run?.();
            }}
          >
            {detail.action.label}
          </button>
        {/if}

        <button
          type="button"
          aria-label="Dismiss"
          class="-mr-1 grid h-5 w-5 flex-none place-items-center rounded text-ink-faint transition-colors hover:bg-panel-alt hover:text-ink"
          onclick={dismiss}
        >
          <IconButton icon="close" role="img" class="text-sm" />
        </button>

        <span
          aria-hidden="true"
          class="toast-progress pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left opacity-70 motion-reduce:hidden {dot}"
          style:animation-duration="{duration}ms"
          style:animation-play-state={paused ? "paused" : "running"}
        ></span>
      </div>
    {/key}
  </div>
{/if}

<style>
  .toast-progress {
    animation-name: toast-progress;
    animation-timing-function: linear;
    animation-fill-mode: forwards;
  }

  @keyframes toast-progress {
    from {
      transform: scaleX(1);
    }
    to {
      transform: scaleX(0);
    }
  }
</style>
