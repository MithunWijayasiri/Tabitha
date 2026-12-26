<script lang="ts">
  import { notification, settings } from "@/core/state";
  import {
    Notification,
    IconButton,
    Tab,
    General,
    Appearance,
    Backup,
    KeyboardShortcuts,
    About,
    Commands,
  } from "@/core/components";
  import { EXT_NAME } from "@/core/constants";
  import { resolvedTheme, tooltip } from "@/core/utils";

  // Tags moved into Appearance; replace the old route so Back never returns to it.
  if (location.hash === "#tags") history.replaceState(null, "", "#appearance");

  let group: string;

  function toggleTheme() {
    settings.changeSetting(
      "theme",
      $resolvedTheme === "dark" ? "light" : "dark",
    );
  }
</script>

<header class="flex-none border-b-[1.5px] border-keyline bg-panel">
  <div class="mx-auto flex max-w-3xl items-center gap-6 px-6">
    <h1 class="py-3 text-[22px] leading-none">{EXT_NAME}</h1>

    <nav class="ml-auto flex items-center gap-6">
      <Tab title="General" path="general" bind:group />
      <Tab title="Appearance" path="appearance" bind:group />
      <Tab title="Backup" path="backup" bind:group />
      <Tab title="Shortcuts" path="keyboard-shortcuts" bind:group />
      <Tab title="About" path="about" bind:group />
    </nav>

    <button
      type="button"
      class="grid h-7 w-7 place-items-center rounded text-ink-muted hover:bg-panel-alt hover:text-ink"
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
  </div>
</header>

<main class="flex-1 overflow-y-auto">
  <div class="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-7">
    {#if group === "appearance"}
      <Appearance />
    {:else if group === "backup"}
      <Backup />
    {:else if group === "keyboard-shortcuts"}
      <KeyboardShortcuts />
    {:else if group === "about"}
      <About />
    {:else}
      <General />
    {/if}
  </div>
</main>

<Notification detail={$notification} />

<Commands />

<svelte:head>
  <title>{EXT_NAME} settings</title>
</svelte:head>
