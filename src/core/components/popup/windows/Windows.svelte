<script lang="ts">
  import type { BrowserTab } from "@/core/types";
  import { afterUpdate } from "svelte";
  import { getScrollbarPadding } from "@utils/scrollbar";
  import {
    sessions,
    currentSession,
    filterOptions,
    settings,
  } from "@/core/state";
  import { filterWindowTabs } from "@/core/utils";
  import { Window } from "@/core/components";

  export { className as class };
  let className = "";

  let ulEl: HTMLUListElement;

  let scrollBarPadding = "0";

  afterUpdate(() => {
    scrollBarPadding = getScrollbarPadding(ulEl);
  });

  const session = sessions.selection;

  $: current = $session === $currentSession;

  $: hasTabs = !!$session?.windows?.length && !!$session?.tabsNumber;

  $: query = $filterOptions?.query.trim() ?? "";

  $: matchedTabs = query
    ? ($session?.windows ?? []).reduce(
        (total, win) => total + filterWindowTabs(win.tabs, query).length,
        0,
      )
    : ($session?.tabsNumber ?? 0);

  $: savedAt =
    $session?.dateSaved &&
    new Date($session.dateSaved).toLocaleString(navigator.language, {
      dateStyle: "medium",
      timeStyle: "short",
    });

  function deleteTab(windowIndex: number, tab: BrowserTab | undefined) {
    sessions.removeTab(windowIndex, tab);
  }
</script>

<!-- min-w-0: without it a long tab title widens the pane past the popup, pushing row controls off-screen. -->
<div class="flex min-h-0 min-w-0 flex-col bg-panel-alt {className}">
  {#if hasTabs}
    <div
      class="flex flex-none flex-wrap items-baseline gap-x-2.5 gap-y-1.5 border-b border-line px-5 py-2.5"
    >
      <h2 class="min-w-0 truncate text-[19px] leading-tight">
        {current ? "Current session" : $session.title}
      </h2>

      <p class="facts flex-wrap">
        <span>{current ? "Open now" : `Saved ${savedAt}`}</span>
        <span class="sep">&middot;</span>
        <span
          >{$session.windows.length}
          {$session.windows.length === 1 ? "window" : "windows"}</span
        >
        <span class="sep">&middot;</span>
        {#if query}
          <span class="font-medium text-accent">
            {matchedTabs} of {$session.tabsNumber}
            {$session.tabsNumber === 1 ? "tab" : "tabs"} match
          </span>
        {:else}
          <span
            >{$session.tabsNumber}
            {$session.tabsNumber === 1 ? "tab" : "tabs"}</span
          >
        {/if}
        {#if $session.tag}
          <span class="sep">&middot;</span>
          <span
            class="rounded-sm px-1 py-0.5 uppercase tracking-[0.12em]"
            style:background-color={$settings.tags[$session.tag]?.bgColor}
            style:color={$settings.tags[$session.tag]?.textColor}
            >{$session.tag}</span
          >
        {/if}
      </p>
    </div>

    {#if query && matchedTabs === 0}
      <div
        class="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center"
      >
        <p class="max-w-[22rem] text-xs text-ink-muted">
          No tab in this session matches “{query}”.
        </p>
        <button
          type="button"
          class="rounded border border-line bg-panel px-3 py-1 text-xs font-medium text-ink hover:bg-panel-alt"
          on:click={() => ($filterOptions.query = "")}
        >
          Clear search
        </button>
      </div>
    {:else}
      <ul
        bind:this={ulEl}
        class="flex-1 overflow-y-auto pb-4 pl-4"
        style:padding-right="calc(1rem + {scrollBarPadding})"
      >
        {#each $session.windows as window, windowIndex (window.id)}
          <Window
            {window}
            {current}
            index={windowIndex + 1}
            on:delete={(event) => {
              deleteTab(windowIndex, event.detail);
            }}
          />
        {/each}
      </ul>
    {/if}
  {:else}
    <div class="flex flex-1 items-center justify-center px-8">
      <p class="max-w-[22rem] text-center text-xs text-ink-faint">
        Select a session on the left to read its windows and tabs.
      </p>
    </div>
  {/if}
</div>
