<script lang="ts">
  import { EXT_NAME, isPopup } from "@/core/constants";
  import { filterOptions, sessions, settings } from "@/core/state";
  import { SearchBar, IconButton, Sorting, TagFilter } from "@/core/components";
  import { openFullView, openOptions } from "@utils/extension";
  import { resolvedTheme, tooltip } from "@/core/utils";

  $: count = $sessions?.length ?? 0;

  $: tabsCount = ($sessions ?? []).reduce(
    (total, session) => total + (session.tabsNumber ?? 0),
    0,
  );

  function toggleTheme() {
    settings.changeSetting(
      "theme",
      $resolvedTheme === "dark" ? "light" : "dark",
    );
  }
</script>

<header
  class="flex flex-none items-center gap-3 border-b-[1.5px] border-keyline bg-panel px-4 py-2"
>
  <h1 class="text-[22px] leading-none">{EXT_NAME}</h1>

  <p class="label pt-1">
    {count}
    {count === 1 ? "session" : "sessions"} &middot; {tabsCount}
    {tabsCount === 1 ? "tab" : "tabs"}
  </p>

  <div class="ml-auto flex items-center gap-1">
    <SearchBar bind:value={$filterOptions.query} />

    <TagFilter />
    <Sorting />

    <span aria-hidden="true" class="mx-1 h-4 w-px bg-line"></span>

    {#if isPopup}
      <button
        type="button"
        class="tool"
        use:tooltip={{ title: "Open full view" }}
        on:click={async () => {
          await openFullView();
          window.close();
        }}
      >
        <IconButton icon="open" role="img" class="text-lg" />
      </button>
    {/if}

    <button
      type="button"
      class="tool"
      aria-label={$resolvedTheme === "dark"
        ? "Switch to light theme"
        : "Switch to dark theme"}
      use:tooltip={{
        title: $resolvedTheme === "dark" ? "Light theme" : "Dark theme",
      }}
      on:click={toggleTheme}
    >
      <IconButton
        icon={$resolvedTheme === "dark" ? "sun" : "moon"}
        role="img"
        class="text-lg"
      />
    </button>

    <button
      type="button"
      class="tool"
      use:tooltip={{ title: "Settings" }}
      on:click={async () => {
        await openOptions();

        if (isPopup) window.close();
      }}
    >
      <IconButton icon="settings" role="img" class="text-lg" />
    </button>
  </div>
</header>
