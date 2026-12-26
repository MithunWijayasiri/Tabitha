<script lang="ts">
  import { createEventDispatcher } from "svelte";
  import { Modal, Tag } from "@/core/components";
  import { settings } from "@/core/state";
  import { addTag, tagHue } from "@/core/utils";

  export let open = false;
  /** Tag of the session being edited; preselected and removable. */
  export let current: string | undefined = undefined;

  let selectVal = "createANewTag";
  let newName = "";

  $: if (open) preselect();

  // A function so only `open` re-runs it: a settings change must not undo the user's pick.
  function preselect() {
    selectVal =
      current && Object.hasOwn($settings.tags, current)
        ? current
        : "createANewTag";
    newName = "";
  }

  $: creating = selectVal === "createANewTag";
  $: name = creating ? newName.trim() : selectVal;

  const dispatch = createEventDispatcher<{ tagSubmit: string | undefined }>();
</script>

<Modal bind:open width="22rem">
  <svelte:fragment slot="header">
    {current ? "Change tag" : "Add a tag"}
    <Tag
      name={name || "tag"}
      hue={tagHue($settings.tags, name)}
      class="ml-2 align-middle"
    />
  </svelte:fragment>

  <form
    slot="content"
    class="flex flex-col gap-4"
    on:submit|preventDefault={() => {
      if (!name) return;

      if (creating) addTag(name);

      dispatch("tagSubmit", name);

      open = false;
    }}
  >
    <label class="flex flex-col gap-2">
      <span class="label">Tag</span>
      <!-- Own chevron: the native arrow ignores padding and hugs the border. -->
      <span class="relative">
        <select
          name="tags"
          id="tags"
          class="w-full appearance-none rounded border border-line bg-field py-1.5 pl-2 pr-8 text-xs font-medium text-ink outline-none focus:border-accent"
          bind:value={selectVal}
        >
          <option value="createANewTag">New tag…</option>
          {#if $settings.tags}
            {#each Object.keys($settings.tags) as name (name)}
              <option value={name}>{name}</option>
            {/each}
          {/if}
        </select>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          class="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 fill-none stroke-current stroke-2 text-ink-muted"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </span>
    </label>

    {#if creating}
      <label class="flex flex-col gap-2">
        <span class="label">Name</span>
        <input
          type="text"
          minlength="1"
          maxlength="15"
          placeholder="e.g. Personal"
          class="border-b-[1.5px] border-line bg-transparent px-1 pb-1.5 text-sm font-medium outline-none placeholder:font-normal placeholder:text-ink-faint focus:border-accent"
          bind:value={newName}
        />
      </label>
    {/if}

    <div class="flex justify-end gap-3 border-t border-line pt-3">
      {#if current}
        <button
          type="button"
          class="rounded border border-line px-3 py-1.5 text-xs font-semibold text-ink-muted hover:bg-panel-alt hover:text-danger"
          on:click={() => {
            dispatch("tagSubmit", undefined);
            open = false;
          }}
        >
          Remove
        </button>
      {/if}

      <button
        class="rounded bg-accent px-4 py-1.5 text-xs font-semibold text-accent-content hover:bg-accent-focus disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-faint"
        disabled={!name}
      >
        Save
      </button>
    </div>
  </form>
</Modal>
