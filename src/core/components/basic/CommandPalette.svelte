<script lang="ts">
  import { tick } from "svelte";
  import type { Command } from "@/core/commands";
  import { Modal } from "@/core/components";

  export let open = false;
  export let commands: Command[] = [];

  let query = "";
  let activeIndex = 0;
  let inputEl: HTMLInputElement;

  $: if (open) {
    query = "";
    activeIndex = 0;
    tick().then(() => inputEl?.focus());
  }

  $: matches = commands.filter(
    (command) =>
      command.palette &&
      command.title.toLowerCase().includes(query.trim().toLowerCase()),
  );

  $: if (activeIndex >= matches.length) activeIndex = 0;

  function runCommand(command: Command) {
    open = false;
    command.run();
  }

  function onKeydown(event: KeyboardEvent) {
    if (!matches.length) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      activeIndex = (activeIndex + 1) % matches.length;
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      activeIndex = (activeIndex - 1 + matches.length) % matches.length;
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = matches[activeIndex] ?? matches[0];
      if (target) runCommand(target);
    }
  }
</script>

<Modal bind:open width="26rem">
  <svelte:fragment slot="content">
    <input
      bind:this={inputEl}
      bind:value={query}
      type="text"
      spellcheck={false}
      placeholder="Type a command"
      role="combobox"
      aria-label="Command"
      aria-controls="command-palette-list"
      aria-expanded={matches.length > 0}
      aria-autocomplete="list"
      aria-activedescendant={matches.length
        ? `command-palette-option-${activeIndex}`
        : undefined}
      class="w-full border-b-[1.5px] border-line bg-transparent px-1 pb-2 text-sm font-medium outline-none placeholder:font-normal placeholder:text-ink-faint focus:border-accent"
      on:keydown={onKeydown}
    />

    {#if matches.length}
      <ul
        id="command-palette-list"
        role="listbox"
        aria-label="Commands"
        class="max-h-[18rem] overflow-y-auto"
      >
        {#each matches as command, index (command.title)}
          <li role="presentation">
            <button
              type="button"
              id="command-palette-option-{index}"
              role="option"
              aria-selected={index === activeIndex}
              class="flex w-full items-center gap-3 rounded px-2.5 py-2 text-left text-xs font-medium {index ===
              activeIndex
                ? 'bg-accent-soft text-ink'
                : 'text-ink-muted hover:bg-panel-alt hover:text-ink'}"
              on:mouseenter={() => (activeIndex = index)}
              on:click={() => runCommand(command)}
            >
              <span class="flex-1 truncate">{command.title}</span>
              {#if command.hint}
                <kbd class="kbd">{command.hint}</kbd>
              {/if}
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="px-2 py-4 text-xs text-ink-faint">
        No command matches “{query.trim()}”.
      </p>
    {/if}
  </svelte:fragment>
</Modal>
