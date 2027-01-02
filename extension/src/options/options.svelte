<script lang="ts">
  import { notification, settings } from "@/core/state";
  import {
    Notification,
    IconButton,
    General,
    Saving,
    Appearance,
    Tags,
    BackupReset,
    KeyboardShortcuts,
    About,
    Commands,
  } from "@/core/components";
  import { EXT_NAME } from "@/core/constants";
  import { resolvedTheme, tooltip } from "@/core/utils";

  const pages = [
    { path: "general", title: "General", component: General },
    { path: "saving", title: "Saving", component: Saving },
    { path: "appearance", title: "Appearance", component: Appearance },
    {
      path: "tags",
      title: "Tags",
      description:
        "Each new tag gets its own colour, shown beside its sessions in the list. Rename a tag here and every session that carries it follows.",
      component: Tags,
    },
    { path: "backup", title: "Backup & reset", component: BackupReset },
    {
      path: "keyboard-shortcuts",
      title: "Shortcuts",
      description:
        "These work whenever the panel or the full view has focus and you are not typing in a field.",
      component: KeyboardShortcuts,
    },
    { path: "about", title: "About", component: About },
  ];

  const readHash = () => location.hash.slice(1);

  let path = readHash();
  let scroller: HTMLElement;

  $: page = pages.find((entry) => entry.path === path) ?? pages[0]!;

  function toggleTheme() {
    settings.changeSetting(
      "theme",
      $resolvedTheme === "dark" ? "light" : "dark",
    );
  }
</script>

<svelte:window
  on:hashchange={() => {
    path = readHash();
    scroller.scrollTop = 0;
  }}
/>

<header class="flex-none border-b-[1.5px] border-keyline bg-panel">
  <div class="mx-auto flex max-w-5xl items-center gap-3 px-6 py-3">
    <h1 class="text-2xl leading-none">{EXT_NAME}</h1>
    <span class="text-base text-ink-muted">Settings</span>

    <button
      type="button"
      class="ml-auto grid h-10 w-10 place-items-center rounded-md text-ink-muted hover:bg-panel-alt hover:text-ink"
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
        class="text-xl"
      />
    </button>
  </div>
</header>

<div bind:this={scroller} class="min-h-0 flex-1 overflow-y-auto">
  <div class="mx-auto flex max-w-5xl items-start gap-10 px-6">
    <nav
      aria-label="Settings"
      class="sticky top-0 flex w-48 flex-none flex-col gap-1 py-8"
    >
      {#each pages as entry (entry.path)}
        <a
          href="#{entry.path}"
          aria-current={entry === page ? "page" : undefined}
          class="rounded-md px-4 py-2.5 text-base font-medium transition-colors {entry ===
          page
            ? 'bg-accent text-accent-content'
            : 'text-ink-muted hover:bg-panel hover:text-ink'}"
        >
          {entry.title}
        </a>
      {/each}
    </nav>

    <main class="flex min-w-0 flex-1 flex-col gap-8 py-8">
      <div>
        <h2 class="text-3xl leading-tight">{page.title}</h2>
        {#if page.description}
          <p class="mt-2 max-w-[60ch] text-base text-ink-muted">
            {page.description}
          </p>
        {/if}
      </div>

      <svelte:component this={page.component} />
    </main>
  </div>
</div>

<Notification detail={$notification} />

<Commands />

<svelte:head>
  <title>{EXT_NAME} settings</title>
</svelte:head>
