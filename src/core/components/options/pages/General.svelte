<script lang="ts">
  import { settings } from "@/core/state";
  import { Choice, Switch, Section, ConfirmModal } from "@/core/components";
  import { handleFilterListChange, sendMessage } from "@/core/utils";

  $: urlList = $settings.urlFilterList?.join("\n") ?? "";

  const currentScopes = [
    { value: false, label: "All windows" },
    { value: true, label: "This window only" },
  ];

  const autoSaveModes = [
    { value: true, label: "Replace last" },
    { value: false, label: "Keep several" },
  ];

  let resetShow = false;

  const resetMessage = [
    "These will reset:",
    "• Theme and colours",
    "• All options, including the address filter",
    "• Autosave (turns off)",
    "• Tag list and tag colours",
    "",
    "Your saved sessions stay.",
  ].join("\n");

  // Background reads the timer from storage: the write must land first.
  async function reschedule(stored: Promise<void>) {
    await stored;

    sendMessage({ message: "scheduleAutoSave" });
  }

  function clampSetting(
    event: Event & { currentTarget: HTMLInputElement },
    key: "autoSaveMaxSessions" | "autoSaveTimer",
    min: number,
    max: number,
  ) {
    const value = Math.min(
      Math.max(Number(event.currentTarget.value), min),
      max,
    );

    event.currentTarget.value = String(value);

    return settings.changeSetting(key, value);
  }
</script>

<Section title="Interface">
  <Switch
    title="Open in a panel"
    description="Turn this off and the toolbar button opens the full tab view instead."
    checked={$settings.popupView}
    on:change={() => {
      settings.changeSetting("popupView", !$settings.popupView);
    }}
  />

  <Choice
    title="Current session shows"
    description="Save follows this choice. Autosave always covers every window."
    options={currentScopes}
    value={$settings.currentWindowOnly}
    on:select={(event) =>
      settings.changeSetting("currentWindowOnly", event.detail)}
  />
</Section>

<Section title="Saving sessions">
  <Switch
    title="Skip the name prompt when saving"
    description="Saves straight away, named with the date and time. Rename it later."
    checked={$settings.doNotAskForTitle}
    on:change={() => {
      settings.changeSetting("doNotAskForTitle", !$settings.doNotAskForTitle);
    }}
  />

  <Switch
    title="Leave pinned tabs out of saved sessions"
    checked={$settings.excludePinned}
    on:change={() =>
      settings.changeSetting("excludePinned", !$settings.excludePinned)}
  />

  <label class="flex flex-col gap-2 border-t border-line py-3">
    <span class="text-sm font-medium text-ink"
      >Only save matching addresses</span
    >
    <span class="text-xs text-ink-faint"
      >One match pattern per line. Leave empty to save every tab.</span
    >
    <textarea
      name="filter-list"
      id="filter-list"
      rows="6"
      placeholder={`https://*.google.com/*
https://www.youtube.com/*
file:///*/*`}
      class="mt-1 resize-none rounded border border-line bg-field p-2.5 font-mono text-xs text-ink outline-none placeholder:text-ink-faint focus:border-accent"
      inputmode="url"
      value={urlList}
      on:change={(ev) => handleFilterListChange(ev, urlList)}></textarea>
  </label>
</Section>

<Section title="Autosave">
  <Switch
    title="Autosave"
    description="Saves all open windows in the background."
    checked={$settings.autoSave}
    on:change={() =>
      reschedule(settings.changeSetting("autoSave", !$settings.autoSave))}
  />

  {#if $settings.autoSave}
    <Choice
      title="When a new autosave is made"
      description={$settings.autoSaveReplace
        ? "Replace last keeps only the newest one."
        : "Keep several builds up a short history."}
      options={autoSaveModes}
      value={$settings.autoSaveReplace}
      on:select={(event) =>
        settings.changeSetting("autoSaveReplace", event.detail)}
    />

    {#if !$settings.autoSaveReplace}
      <label class="flex items-center gap-4 border-t border-line py-3">
        <span class="flex-1">
          <span class="block text-sm font-medium text-ink"
            >Autosaves to keep</span
          >
          <span class="mt-1 block text-xs text-ink-faint"
            >The oldest is deleted at the limit. 1 to 15.</span
          >
        </span>
        <input
          type="number"
          class="h-8 w-16 flex-none rounded border border-line bg-field text-center text-sm font-medium text-ink outline-none focus:border-accent"
          min="1"
          max="15"
          value={$settings.autoSaveMaxSessions}
          on:change={(event) =>
            clampSetting(event, "autoSaveMaxSessions", 1, 15)}
        />
      </label>
    {/if}

    <label class="flex items-center gap-4 border-t border-line py-3">
      <span class="flex-1">
        <span class="block text-sm font-medium text-ink">Save every</span>
        <span class="mt-1 block text-xs text-ink-faint"
          >1 to 1440. Skipped if no tabs changed.</span
        >
      </span>
      <input
        type="number"
        class="h-8 w-16 flex-none rounded border border-line bg-field text-center text-sm font-medium text-ink outline-none focus:border-accent"
        min="1"
        max="1440"
        value={$settings.autoSaveTimer}
        on:change={(event) =>
          reschedule(clampSetting(event, "autoSaveTimer", 1, 1440))}
      />
      <span class="text-xs text-ink-muted">minutes</span>
    </label>
  {/if}
</Section>

<Section title="Restoring sessions">
  <Switch
    title="Restore tabs unloaded"
    description="Each tab loads the first time you click it, so restoring a large session is fast and uses little memory."
    checked={$settings.discarded}
    on:change={() => settings.changeSetting("discarded", !$settings.discarded)}
  />
</Section>

<Section title="Reset">
  <div class="border-t border-line pt-3">
    <button
      type="button"
      class="rounded border border-danger px-4 py-1.5 text-xs font-semibold text-danger transition-colors hover:bg-danger hover:text-danger-content"
      on:click={() => (resetShow = true)}
    >
      Reset all settings
    </button>
  </div>
</Section>

<ConfirmModal
  bind:open={resetShow}
  title="Reset all settings"
  message={resetMessage}
  confirmLabel="Reset"
  on:confirm={() => {
    reschedule(settings.clear());
    resetShow = false;
  }}
/>
