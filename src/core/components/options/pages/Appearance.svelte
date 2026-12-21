<script lang="ts">
  import type { Theme } from "@/core/types";
  import { settings } from "@/core/state";
  import { Section, TagEditor } from "@/core/components";
  import { resolvedTheme } from "@/core/utils";

  const themes: { value: Theme; label: string }[] = [
    { value: "system", label: "System" },
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
  ];

  const accentPresets: { label: string; value: string }[] = [
    { label: "Tomato", value: "#cf4630" },
    { label: "Ochre", value: "#b8801e" },
    { label: "Blue", value: "#2563eb" },
    { label: "Indigo", value: "#4f46e5" },
    { label: "Violet", value: "#7c3aed" },
    { label: "Rose", value: "#e11d48" },
    { label: "Teal", value: "#0d9488" },
    { label: "Slate", value: "#52525b" },
  ];

  $: currentAccent = $settings.accentColor?.toLowerCase() ?? "";
  $: pickerColor =
    currentAccent || ($resolvedTheme === "dark" ? "#3cc3a9" : "#0e5d51");
  $: defaultSwatch = $resolvedTheme === "dark" ? "#3cc3a9" : "#0e5d51";
</script>

<Section title="Appearance">
  <div class="flex items-center gap-4 border-t border-line py-3">
    <div class="min-w-0 flex-1">
      <span class="block text-sm font-medium text-ink">Theme</span>
      <span class="mt-1 block text-xs text-ink-faint"
        >Follow your system setting or pick light or dark explicitly.</span
      >
    </div>

    <div
      role="radiogroup"
      aria-label="Theme"
      class="inline-flex flex-none rounded border border-line bg-field p-0.5"
    >
      {#each themes as option (option.value)}
        <button
          type="button"
          role="radio"
          aria-checked={$settings.theme === option.value}
          class="rounded-sm px-3 py-1 text-xs font-semibold transition-colors {$settings.theme ===
          option.value
            ? 'bg-accent text-accent-content'
            : 'text-ink-muted hover:text-ink'}"
          on:click={() => settings.changeSetting("theme", option.value)}
        >
          {option.label}
        </button>
      {/each}
    </div>
  </div>

  <div class="flex flex-wrap items-center gap-4 border-t border-line pt-3">
    <div class="min-w-0 flex-1">
      <span class="block text-sm font-medium text-ink">Accent colour</span>
      <span class="mt-1 block text-xs text-ink-faint"
        >Used for buttons, active states, and search highlights.</span
      >
    </div>

    <div class="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        title="Default"
        aria-label="Use default accent colour"
        aria-pressed={!currentAccent}
        style:background-color={defaultSwatch}
        class="h-6 w-6 rounded-sm border transition-transform hover:scale-105 {!currentAccent
          ? 'border-ink ring-2 ring-ink/30'
          : 'border-line'}"
        on:click={() => settings.changeSetting("accentColor", "")}
      ></button>

      {#each accentPresets as preset (preset.value)}
        <button
          type="button"
          title={preset.label}
          aria-label="Use {preset.label} accent colour"
          aria-pressed={currentAccent === preset.value}
          style:background-color={preset.value}
          class="h-6 w-6 rounded-sm border transition-transform hover:scale-105 {currentAccent ===
          preset.value
            ? 'border-ink ring-2 ring-ink/30'
            : 'border-line'}"
          on:click={() => settings.changeSetting("accentColor", preset.value)}
        ></button>
      {/each}

      <!-- Native picker for any custom hex color outside the presets. -->
      <label
        title="Custom colour"
        class="relative ml-1 flex h-6 cursor-pointer items-center gap-1.5 rounded-sm border border-line bg-field px-1.5 focus-within:outline focus-within:outline-2 focus-within:outline-accent"
      >
        <span
          aria-hidden="true"
          class="h-3.5 w-3.5 rounded-[2px] border border-line"
          style:background-color={pickerColor}
        ></span>
        <span class="font-mono text-[10px] uppercase text-ink-muted">
          {currentAccent || "Default"}
        </span>
        <input
          type="color"
          aria-label="Custom accent colour"
          class="sr-only"
          value={pickerColor}
          on:input={(event) =>
            settings.changeSetting("accentColor", event.currentTarget.value)}
        />
      </label>

      {#if currentAccent}
        <button
          type="button"
          class="rounded border border-line bg-field px-2 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:bg-panel-alt hover:text-ink"
          on:click={() => settings.changeSetting("accentColor", "")}
        >
          Reset
        </button>
      {/if}
    </div>
  </div>
</Section>

<Section
  title="Tags"
  description="A tag colours the band beside a session in the list. Rename a tag here and every session that carries it follows."
>
  <TagEditor />
</Section>
