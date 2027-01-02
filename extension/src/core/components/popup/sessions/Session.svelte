<script lang="ts">
  import browser from "webextension-polyfill";
  import type { SessionSummary } from "@/core/types";
  import type { RestoreIntoWindowResult } from "@/background/utils/restoreIntoWindow";
  import { createEventDispatcher } from "svelte";
  import {
    settings,
    filterOptions,
    notification,
    sessions,
  } from "@/core/state";
  import { IconButton, SiteChips } from "@/core/components";
  import {
    sendMessage,
    highlightMatch,
    sessionStore,
    getRelativeTime,
  } from "@/core/utils";

  export let session: SessionSummary;

  const selected = sessions.selection;

  const dispatch = createEventDispatcher();

  $: title = highlightMatch(session?.title, $filterOptions?.query.trim(), {
    caseSensitive: false,
  });

  $: isSelected = $selected?.id === session.id;

  // Imported tags can be missing from the settings, and "constructor" is a valid one.
  $: hue =
    session?.tag && Object.hasOwn($settings.tags, session.tag)
      ? $settings.tags[session.tag]
      : undefined;

  $: band =
    hue !== undefined
      ? `hsl(${hue} var(--tag-band))`
      : session?.tag
        ? "hsl(var(--accent))"
        : "hsl(var(--line))";

  async function openSession() {
    const full = await sessionStore.hydrate(session);

    sendMessage({
      message: "restoreSession",
      session: full,
      discarded: $settings.discarded,
    });
  }

  async function openInThisWindow() {
    const [full, currentWindow] = await Promise.all([
      sessionStore.hydrate(session),
      browser.windows.getCurrent(),
    ]);

    if (currentWindow.id === undefined) return;

    const result = (await sendMessage({
      message: "restoreIntoWindow",
      session: full,
      windowId: currentWindow.id,
      discarded: $settings.discarded,
    })) as RestoreIntoWindowResult | undefined;

    if (!result) return;

    if (result.skippedWindows > 0) {
      const skippedLabel = currentWindow.incognito
        ? result.skippedWindows === 1
          ? "normal window"
          : "normal windows"
        : result.skippedWindows === 1
          ? "private window"
          : "private windows";

      notification.warning(
        result.openedTabs > 0
          ? `Opened ${result.openedTabs} ${result.openedTabs === 1 ? "tab" : "tabs"}`
          : "Nothing opened",
        `Skipped ${result.skippedWindows} ${skippedLabel} (${result.skippedTabs} ${result.skippedTabs === 1 ? "tab" : "tabs"})`,
      );
    } else if (result.openedTabs > 0) {
      notification.success(
        `Opened ${result.openedTabs} ${result.openedTabs === 1 ? "tab" : "tabs"} in this window`,
      );
    }
  }
</script>

<li
  class="group relative border-t border-line {isSelected
    ? 'bg-accent-soft'
    : 'hover:bg-panel-alt'}"
>
  <div class="flex items-center gap-3 pr-3">
    <span
      class="w-[5px] self-stretch rounded-r-[3px]"
      style:background-color={band}
    ></span>

    <button
      type="button"
      class="min-w-0 flex-1 py-2.5 text-left"
      on:click={() => selected.select(session)}
    >
      <h2 class="truncate pr-2 text-[15px] leading-tight">
        <!-- eslint-disable-next-line svelte/no-at-html-tags -->
        {@html title}
      </h2>

      <span class="facts mt-1.5">
        <span>
          {session?.windowsNumber}
          {session?.windowsNumber === 1 ? "window" : "windows"}
        </span>
        <span class="sep">&middot;</span>
        <span>
          {session?.tabsNumber}
          {session?.tabsNumber === 1 ? "tab" : "tabs"}
        </span>
        {#if session?.dateSaved}
          <span class="sep">&middot;</span>
          <span>{getRelativeTime(session.dateSaved)}</span>
        {/if}
        {#if session.tag}
          <span class="sep">&middot;</span>
          <span class="truncate uppercase tracking-[0.12em]">
            {session.tag}
          </span>
        {/if}
      </span>

      <SiteChips sites={session.sites} tabsNumber={session.tabsNumber} />
    </button>
  </div>

  <div
    class="absolute right-2 top-1.5 hidden items-center gap-2 rounded border border-line/80 px-2 py-1 shadow-sm group-hover:flex group-focus-within:flex {isSelected
      ? 'bg-accent-soft'
      : 'bg-panel-alt'}"
  >
    <IconButton
      icon="open"
      title="Restore session"
      class="text-base text-ink-muted hover:text-accent-focus"
      on:click={openSession}
    />

    <IconButton
      icon="tab"
      title="Open in this window"
      class="text-base text-ink-muted hover:text-accent-focus"
      on:click={openInThisWindow}
    />

    <IconButton
      icon="rename"
      title="Rename session"
      class="text-base text-ink-muted hover:text-accent-focus"
      on:click={async () => {
        await selected.select(session);
        dispatch("renameModal");
      }}
    />

    <IconButton
      icon="tag"
      title={session?.tag ? "Change tag" : "Add tag"}
      class="text-base text-ink-muted hover:text-accent-focus"
      on:click={async () => {
        const { id, tag } = session; // the row can be reused during the await
        await selected.select(session);
        dispatch("tagsModal", { id, tag });
      }}
    />

    <IconButton
      icon="delete"
      title="Delete session"
      class="text-base text-ink-muted hover:text-danger"
      on:click={async () => {
        await selected.select(session);
        dispatch("deleteModal");
      }}
    />
  </div>
</li>
