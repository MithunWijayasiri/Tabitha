<script lang="ts">
  import type { Theme } from "@/core/types";
  import { settings } from "@/core/state";
  import { Choice, Row, Section } from "@/core/components";
  import { accentPresets, resolvedTheme } from "@/core/utils";

  const themes: { value: Theme; label: string }[] = [
    { value: "system", label: "System" },
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
  ];

  const swatches = [{ label: "Default", value: "" }, ...accentPresets];

  $: currentAccent = $settings.accentColor?.toLowerCase() ?? "";
  $: defaultSwatch = $resolvedTheme === "dark" ? "#3cc3a9" : "#0e5d51";
  $: pickerColor = currentAccent || defaultSwatch;
  $: isCustom = !swatches.some(({ value }) => value === currentAccent);
</script>

<Section>
  <Choice
    title="Theme"
    description="Follow your system setting or pick light or dark explicitly."
    options={themes}
    value={$settings.theme}
    on:select={(event) => settings.changeSetting("theme", event.detail)}
  />

  <Row
    title="Accent colour"
    description="Used for buttons, active states, and search highlights."
    stacked
  >
    <div class="flex flex-wrap items-center gap-3">
      {#each swatches as { label, value } (value)}
        <button
          type="button"
          title={label}
          aria-label="Use {label.toLowerCase()} accent colour"
          aria-pressed={currentAccent === value}
          style:background-color={value || defaultSwatch}
          class="h-9 w-9 rounded-md border transition-transform hover:scale-105 {currentAccent ===
          value
            ? 'border-ink ring-2 ring-ink/30'
            : 'border-line'}"
          on:click={() => settings.changeSetting("accentColor", value)}
        ></button>
      {/each}

      <!-- Native picker for any custom hex color outside the presets. -->
      <label
        title="Custom colour"
        class="btn relative gap-2 {isCustom
          ? 'border-ink ring-2 ring-ink/30'
          : ''} focus-within:outline focus-within:outline-2 focus-within:outline-accent"
      >
        <!-- A colour wheel until a custom colour is set: the current one is already shown as a swatch. -->
        <span
          aria-hidden="true"
          class="h-5 w-5 rounded-full border border-line"
          style:background={isCustom
            ? currentAccent
            : "conic-gradient(#c45245, #917322, #508240, #3c79be, #8665c0, #bc4f8a, #c45245)"}
        ></span>
        {isCustom ? currentAccent : "Custom"}
        <input
          type="color"
          aria-label="Custom accent colour"
          class="sr-only"
          value={pickerColor}
          on:input={(event) =>
            settings.changeSetting("accentColor", event.currentTarget.value)}
        />
      </label>
    </div>
  </Row>
</Section>
