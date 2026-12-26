<script lang="ts">
  import type { Theme } from "@/core/types";
  import { notification, settings } from "@/core/state";
  import { Choice, Row, Section } from "@/core/components";
  import { accentPresets, HEX_RE, resolvedTheme } from "@/core/utils";

  const themes: { value: Theme; label: string }[] = [
    { value: "system", label: "System" },
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
  ];

  const swatches = [{ label: "Default", value: "" }, ...accentPresets];

  $: currentAccent = $settings.accentColor?.toLowerCase() ?? "";
  $: defaultSwatch = $resolvedTheme === "dark" ? "#3cc3a9" : "#0e5d51";
  $: customAccent = customOnly(currentAccent);

  const customOnly = (color: string) =>
    swatches.some(({ value }) => value === color) ? "" : color;

  function applyCode(
    event: Event & { currentTarget: EventTarget & HTMLInputElement },
  ) {
    const input = event.currentTarget;
    const typed = input.value.trim().toLowerCase();
    const color = typed && `#${typed.replace(/^#/, "")}`;

    // Empty goes back to the default accent.
    if (color && !HEX_RE.test(color)) {
      input.value = customAccent;
      notification.error(
        "Enter a colour code like #3c79be",
        `“${typed}” is not one`,
      );
      return;
    }

    settings.changeSetting("accentColor", color);
    input.value = customOnly(color);
  }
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

      <!-- A code field, not input[type=color]: the browser's own picker opens in RGB. -->
      <label class="relative flex items-center">
        <!-- A colour wheel until a custom colour is set: the current one is already shown as a swatch. -->
        <span
          aria-hidden="true"
          class="pointer-events-none absolute left-3 h-5 w-5 rounded-full border border-line"
          style:background={customAccent ||
            "conic-gradient(#c45245, #917322, #508240, #3c79be, #8665c0, #bc4f8a, #c45245)"}
        ></span>
        <input
          type="text"
          aria-label="Custom colour code"
          placeholder="#rrggbb"
          maxlength="7"
          spellcheck="false"
          class="field w-36 !pl-10 !text-sm font-mono {customAccent
            ? 'border-ink ring-2 ring-ink/30'
            : ''}"
          value={customAccent}
          on:change={applyCode}
        />
      </label>
    </div>
  </Row>
</Section>
