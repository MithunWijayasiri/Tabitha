<script lang="ts">
  import browser from "webextension-polyfill";
  import type { BrowserTab, BrowserWindow } from "@/core/types";
  import { createEventDispatcher } from "svelte";
  import { slide } from "svelte/transition";
  import { filterOptions, notification, settings } from "@/core/state";
  import { confirmRequest } from "@/core/commands";
  import { IconButton, TabItem } from "@/core/components";
  import { filterWindowTabs, tooltip, sendMessage } from "@/core/utils";

  const dispatch = createEventDispatcher<{
    delete: BrowserTab | undefined;
  }>();

  export let window: BrowserWindow;

  export let current = false;

  export let index = 1;

  let collapsed = false;

  $: query = $filterOptions?.query.trim() ?? "";

  $: visibleTabs = filterWindowTabs(window?.tabs, query);

  $: name = window?.incognito ? "Private window" : `Window ${index}`;

  $: focused = window?.focused ? "text-link" : "text-ink-muted";

  // Closing takes every tab with it, including any the list leaves out.
  function confirmClose(windowId: number) {
    confirmRequest.set({
      title: "Close window",
      message: `Close ${name.toLowerCase()} and all its tabs?`,
      confirmLabel: "Close window",
      run: () => browser.windows.remove(windowId),
    });
  }

  async function closeTab(tab: BrowserTab) {
    // Captured now: closing the last tab removes this window from the list.
    const closed = { ...window, tabs: [tab] };
    const { index } = await browser.tabs.get(tab.id!);

    await browser.tabs.remove(tab.id!);

    notification.set({
      type: "warning",
      msg: "Tab closed",
      duration: 7000,
      action: { label: "Undo", run: () => reopenTab(closed, index) },
    });
  }

  async function reopenTab(closed: BrowserWindow, index: number) {
    if (await sendMessage({ message: "reopenTab", window: closed, index }))
      notification.success("Tab restored");
    else
      notification.error("Undo failed", "The browser could not reopen the tab");
  }

  function openInNewWindow() {
    sendMessage({
      message: "openWindow",
      window,
      discarded: $settings.discarded,
    });
  }
</script>

{#if visibleTabs.length}
  <li>
    <div class="group flex items-center gap-2.5 px-1.5 pb-1 pt-3.5">
      <IconButton
        icon={window?.incognito ? "incognito" : "window"}
        role="img"
        class="text-sm {focused}"
      />

      <button
        type="button"
        class="label hover:underline {focused}"
        use:tooltip={{ title: "Open in a new window" }}
        on:click={openInNewWindow}
      >
        {name}
      </button>

      <span class="rule"></span>

      <span class="label">
        {#if query}
          {visibleTabs.length} of {window.tabs?.length ?? 0}
        {:else}
          {visibleTabs.length}
        {/if}
        {(query ? (window.tabs?.length ?? 0) : visibleTabs.length) === 1
          ? "tab"
          : "tabs"}
      </span>

      <IconButton
        icon={current ? "close" : "delete"}
        title={current ? "Close this window" : "Remove from session"}
        class="hidden text-base text-ink-muted hover:text-danger group-hover:block group-focus-within:block"
        on:click={() => {
          if (current && window.id) confirmClose(window.id);
          else dispatch("delete");
        }}
      />

      <IconButton
        icon={collapsed ? "expand" : "collapse"}
        title={collapsed ? "Show tabs" : "Hide tabs"}
        class="text-base text-ink-muted hover:text-accent-focus"
        on:click={() => (collapsed = !collapsed)}
      />
    </div>

    {#if !collapsed}
      <ul class="flex flex-col" transition:slide={{ duration: 180 }}>
        {#each visibleTabs as tab (tab.id ?? tab.index)}
          <TabItem
            {tab}
            {current}
            on:delete={() => {
              if (current) closeTab(tab);
              else dispatch("delete", tab);
            }}
          />
        {/each}
      </ul>
    {/if}
  </li>
{/if}
