<script lang="ts">
  import type { TagStyle } from "@/core/types";
  import { notification, sessions, settings } from "@/core/state";
  import { ColorInput, IconButton, Tag } from "@/core/components";
  import { addTag } from "@/core/utils";
  import { defaultTagStyle } from "@/core/constants";

  let addedTag = { name: "", ...defaultTagStyle };

  // Names being edited, keyed by the saved name. No prototype: "constructor" is a valid tag.
  let drafts: Record<string, string> = Object.create(null);

  async function rename(from: string) {
    const to = drafts[from]?.trim();

    if (!to || to === from) return;

    // Autosave pruning deletes by this tag, so it cannot be renamed onto or away from.
    if (from === "Autosave" || to === "Autosave")
      return notification.error(
        "Choose a different tag name",
        "“Autosave” is reserved for automatic saves",
      );

    if (Object.hasOwn($settings.tags, to))
      return notification.error(
        "Choose a different tag name",
        `“${to}” already exists`,
      );

    if (!(await sessions.replaceTag(from, to))) return;

    // Copied: assigning into `$settings` compiles to `settings.set`, which does not exist.
    const tags = { ...$settings.tags };
    const style = tags[from];

    // A second submit can land after the first one already moved it.
    if (!style) return;

    delete tags[from];
    delete drafts[from];
    tags[to] = style;

    settings.changeSetting("tags", tags);
  }

  function recolor(name: string, color: Partial<TagStyle>) {
    settings.changeSetting("tags", {
      ...$settings.tags,
      [name]: { ...$settings.tags[name]!, ...color },
    });
  }

  async function remove(name: string) {
    // Autosave pruning deletes by this tag: drop its colours, leave sessions tagged.
    if (name !== "Autosave" && !(await sessions.replaceTag(name))) return;

    const tags = { ...$settings.tags };

    delete tags[name];
    delete drafts[name];

    settings.changeSetting("tags", tags);
  }
</script>

<div class="flex flex-col">
  {#each Object.keys($settings.tags) as tagName (tagName)}
    <div class="flex flex-wrap items-center gap-4 border-t border-line py-3">
      <form
        class="flex flex-none items-center gap-2"
        on:submit|preventDefault={() => rename(tagName)}
      >
        <input
          type="text"
          value={drafts[tagName] ?? tagName}
          maxlength="15"
          aria-label="Tag name"
          on:input={(ev) => (drafts[tagName] = ev.currentTarget.value)}
          class="w-32 flex-none rounded border border-line bg-field px-2 py-1 text-sm font-medium text-ink outline-none focus:border-accent"
        />

        {#if drafts[tagName]?.trim() && drafts[tagName]?.trim() !== tagName}
          <button
            class="rounded bg-accent px-3 py-1 text-xs font-semibold text-accent-content hover:bg-accent-focus"
          >
            Save
          </button>
        {/if}
      </form>

      <ColorInput
        color={$settings.tags[tagName]!.bgColor}
        on:change={(ev) => recolor(tagName, { bgColor: ev.detail })}
        >Background</ColorInput
      >

      <ColorInput
        color={$settings.tags[tagName]!.textColor}
        on:change={(ev) => recolor(tagName, { textColor: ev.detail })}
        >Text</ColorInput
      >

      <Tag
        name={drafts[tagName]?.length ? drafts[tagName] : tagName}
        bgColor={$settings.tags[tagName]?.bgColor}
        textColor={$settings.tags[tagName]?.textColor}
        class="ml-auto"
      />

      <IconButton
        icon="delete"
        class="text-base text-ink-muted hover:text-danger"
        title="Delete tag"
        on:click={() => remove(tagName)}
      />
    </div>
  {/each}

  <div class="flex flex-wrap items-center gap-4 border-t border-line pt-3">
    <input
      type="text"
      bind:value={addedTag.name}
      minlength="1"
      maxlength="15"
      placeholder="New tag"
      aria-label="New tag name"
      class="w-32 flex-none rounded border border-line bg-field px-2 py-1 text-sm font-medium text-ink outline-none placeholder:font-normal placeholder:text-ink-faint focus:border-accent"
    />

    <ColorInput bind:color={addedTag.bgColor}>Background</ColorInput>
    <ColorInput bind:color={addedTag.textColor}>Text</ColorInput>

    <button
      type="button"
      class="ml-auto rounded bg-accent px-4 py-1.5 text-xs font-semibold text-accent-content hover:bg-accent-focus disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-faint"
      disabled={addedTag.name.trim().length < 1}
      on:click={() => {
        if (addedTag.name.length < 1 || addedTag.name.length > 15) return;

        if (Object.hasOwn($settings.tags, addedTag.name))
          return notification.error(
            "Choose a different tag name",
            `“${addedTag.name}” already exists`,
          );

        addTag(addedTag.name, {
          bgColor: addedTag.bgColor,
          textColor: addedTag.textColor,
        });

        addedTag = { name: "", ...defaultTagStyle };
      }}>Add tag</button
    >
  </div>
</div>
