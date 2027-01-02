<script lang="ts">
  import { settings } from "@/core/state";
  import { ConfirmModal, Row, Section } from "@/core/components";
  import { exportBackup, importBackup, scheduleAutoSave } from "@/core/utils";

  let resetShow = false;

  const resetMessage = [
    "These will reset:",
    "• Theme and accent colour",
    "• All options, including the address filter",
    "• Autosave (turns off)",
    "• Tag list",
    "",
    "Your saved sessions stay.",
  ].join("\n");
</script>

<Section title="Backup">
  <Row
    title="Export"
    description="Writes every saved session and tag colour to one file."
  >
    <button type="button" class="btn btn-primary" on:click={exportBackup}>
      Export sessions
    </button>
  </Row>

  <Row
    title="Import"
    description="Adds the sessions in the file to the ones you already have. It does not replace them."
  >
    <label class="btn">
      Import sessions
      <input
        type="file"
        class="hidden"
        on:change={importBackup}
        accept=".json"
      />
    </label>
  </Row>
</Section>

<Section title="Reset">
  <Row
    title="Reset all settings"
    description="Puts every option back to its default. Your saved sessions stay."
  >
    <button
      type="button"
      class="btn btn-danger"
      on:click={() => (resetShow = true)}
    >
      Reset
    </button>
  </Row>
</Section>

<ConfirmModal
  bind:open={resetShow}
  title="Reset all settings"
  message={resetMessage}
  confirmLabel="Reset"
  on:confirm={() => {
    scheduleAutoSave(settings.clear());
    resetShow = false;
  }}
/>
