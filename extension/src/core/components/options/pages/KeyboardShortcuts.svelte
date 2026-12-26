<script lang="ts">
  import { Section, Shortcut } from "@/core/components";
  import { keymap } from "@/core/constants";
</script>

<Section>
  {#each keymap as binding (binding.code)}
    <Shortcut keybind={binding.keys} action={binding.action} />
  {/each}
</Section>
