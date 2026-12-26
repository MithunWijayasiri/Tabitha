<script lang="ts">
  import { settings } from "@/core/state";
  import { Choice, Row, Switch, Section } from "@/core/components";
  import { handleFilterListChange, scheduleAutoSave } from "@/core/utils";

  $: urlList = $settings.urlFilterList?.join("\n") ?? "";

  const autoSaveModes = [
    { value: true, label: "Replace last" },
    { value: false, label: "Keep several" },
  ];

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

  <Row
    title="Only save matching addresses"
    description="One match pattern per line. Leave empty to save every tab."
    label
    stacked
  >
    <textarea
      name="filter-list"
      id="filter-list"
      rows="5"
      placeholder={`https://*.google.com/*
https://www.youtube.com/*
file:///*/*`}
      class="field !h-auto resize-none !py-3 !text-sm font-mono"
      inputmode="url"
      value={urlList}
      on:change={(ev) => handleFilterListChange(ev, urlList)}></textarea>
  </Row>
</Section>

<Section title="Autosave">
  <Switch
    title="Autosave"
    description="Saves all open windows in the background."
    checked={$settings.autoSave}
    on:change={() =>
      scheduleAutoSave(settings.changeSetting("autoSave", !$settings.autoSave))}
  />

  {#if $settings.autoSave}
    <Row
      title="Save every"
      description="1 to 1440. Skipped if no tabs changed."
      label
    >
      <span class="flex flex-none items-center gap-3">
        <input
          type="number"
          class="field w-24 text-center"
          min="1"
          max="1440"
          value={$settings.autoSaveTimer}
          on:change={(event) =>
            scheduleAutoSave(clampSetting(event, "autoSaveTimer", 1, 1440))}
        />
        <span class="text-sm text-ink-muted">minutes</span>
      </span>
    </Row>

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
      <Row
        title="Autosaves to keep"
        description="The oldest is deleted at the limit. 1 to 15."
        label
      >
        <input
          type="number"
          class="field w-24 flex-none text-center"
          min="1"
          max="15"
          value={$settings.autoSaveMaxSessions}
          on:change={(event) =>
            clampSetting(event, "autoSaveMaxSessions", 1, 15)}
        />
      </Row>
    {/if}
  {/if}
</Section>
