<script lang="ts">
  import { settings } from "@/core/state";
  import { Choice, Switch, Section } from "@/core/components";

  const currentScopes = [
    { value: false, label: "All windows" },
    { value: true, label: "This window only" },
  ];
</script>

<Section title="Opening Tabitha">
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

<Section title="Restoring sessions">
  <Switch
    title="Restore tabs unloaded"
    description="Each tab loads the first time you click it, so restoring a large session is fast and uses little memory."
    checked={$settings.discarded}
    on:change={() => settings.changeSetting("discarded", !$settings.discarded)}
  />
</Section>
