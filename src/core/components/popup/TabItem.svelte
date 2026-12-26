<script lang="ts">
  import browser from "webextension-polyfill";
  import type { BrowserTab } from "@/core/types";
  import { createEventDispatcher } from "svelte";
  import { IconButton } from "@/core/components";
  import { filterOptions, settings } from "@/core/state";
  import {
    getDomain,
    getFavIcon,
    getFavIconType,
    highlightMatch,
    sendMessage,
  } from "@/core/utils";

  export let tab: BrowserTab;
  export let current = false;

  const dispatch = createEventDispatcher<{ delete: BrowserTab }>();

  $: active = tab.active ? "text-link" : "text-ink";

  $: favIconUrl = getFavIcon(tab.url, tab.favIconUrl);

  $: domain = getDomain(tab.url);

  $: title =
    tab.title &&
    highlightMatch(tab.title, $filterOptions?.query.trim(), {
      caseSensitive: false,
    });

  async function switchTo(tabId: number) {
    const { windowId } = await browser.tabs.update(tabId, { active: true });

    await browser.windows.update(windowId!, { focused: true });
  }

  function open(event: MouseEvent) {
    // Modified clicks keep the browser's own link behaviour.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;

    event.preventDefault();

    if (current && tab.id) switchTo(tab.id);
    else
      sendMessage({
        message: "openTab",
        // Only an inactive tab can be restored unloaded.
        tab: { ...tab, active: !$settings.discarded },
        discarded: $settings.discarded,
      });
  }
</script>

{#if tab?.url}
  <li
    class="group flex items-center gap-2.5 rounded-sm px-1.5 py-1 hover:bg-line/40"
  >
    {#if favIconUrl}
      <img
        class="h-4 w-4 max-h-4 max-w-4 flex-none rounded-sm"
        src={favIconUrl}
        alt=""
        role="presentation"
        loading="lazy"
        decoding="async"
      />
    {:else}
      <IconButton
        icon={getFavIconType(tab.url)}
        role="img"
        class="text-base text-ink-faint"
      />
    {/if}

    <a
      class="min-w-0 flex-1 truncate text-[13px] font-medium hover:underline {active}"
      href={tab.url}
      target="_blank"
      rel="noreferrer"
      on:click={open}
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -->
      {@html title}
    </a>

    {#if domain}
      <span
        class="max-w-[9rem] flex-none truncate font-mono text-[10px] text-ink-faint"
        >{domain}</span
      >
    {/if}

    <IconButton
      icon={current ? "close" : "delete"}
      title={current ? "Close tab" : "Remove from session"}
      class="hidden text-base text-ink-muted hover:text-danger group-hover:block group-focus-within:block"
      on:click={() => {
        if (current && tab.id) browser.tabs.remove(tab.id);
        else dispatch("delete", tab);
      }}
    />
  </li>
{/if}
