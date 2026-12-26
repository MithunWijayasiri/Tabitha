<script lang="ts">
  import { notification, sessions, settings } from "@/core/state";
  import { IconButton, Tag } from "@/core/components";
  import { addTag, tagHue } from "@/core/utils";

  let newName = "";

  $: added = newName.trim();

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
    const hue = tags[from];

    // A second submit can land after the first one already moved it.
    if (hue === undefined) return;

    delete tags[from];
    delete drafts[from];

    // Not `tags[to] = hue`: that loses a tag named "__proto__".
    settings.changeSetting("tags", { ...tags, [to]: hue });
  }

  function add() {
    if (!added) return;

    if (Object.hasOwn($settings.tags, added))
      return notification.error(
        "Choose a different tag name",
        `“${added}” already exists`,
      );

    addTag(added);
    newName = "";
  }

  async function remove(name: string) {
    // Autosave pruning deletes by this tag: drop its colour, leave sessions tagged.
    if (name !== "Autosave" && !(await sessions.replaceTag(name))) return;

    const tags = { ...$settings.tags };

    delete tags[name];
    delete drafts[name];

    settings.changeSetting("tags", tags);
  }
</script>

<form class="flex items-center gap-4 px-6 py-4" on:submit|preventDefault={add}>
  <input
    type="text"
    bind:value={newName}
    maxlength="15"
    placeholder="New tag"
    aria-label="New tag name"
    class="field w-56"
  />

  {#if added}
    <Tag name={added} hue={tagHue($settings.tags, added)} />
  {/if}

  <button class="btn btn-primary ml-auto" disabled={!added}>Add tag</button>
</form>

{#each Object.entries($settings.tags) as [tagName, hue] (tagName)}
  {@const draft = drafts[tagName]?.trim()}
  <div class="flex items-center gap-4 border-t border-line px-6 py-4">
    <form
      class="flex flex-none items-center gap-3"
      on:submit|preventDefault={() => rename(tagName)}
    >
      <input
        type="text"
        value={drafts[tagName] ?? tagName}
        maxlength="15"
        aria-label="Tag name"
        on:input={(ev) => (drafts[tagName] = ev.currentTarget.value)}
        class="field w-56"
      />

      {#if draft && draft !== tagName}
        <button class="btn btn-primary">Save</button>
      {/if}
    </form>

    <Tag name={draft?.length ? draft : tagName} {hue} />

    <IconButton
      icon="delete"
      class="ml-auto text-xl text-ink-muted hover:text-danger"
      title="Delete tag"
      on:click={() => remove(tagName)}
    />
  </div>
{/each}
