<script lang="ts">
  import { Section } from "@/core/components";
  import { EXT_NAME, EXT_VER, EXT_MODE, EXT_REPO } from "@/core/constants";
</script>

<Section title="About">
  <dl class="flex flex-col">
    <div class="flex items-center gap-4 border-t border-line py-3">
      <dt class="label flex-1">Extension</dt>
      <dd class="text-sm font-medium text-ink">{EXT_NAME}</dd>
    </div>

    <div class="flex items-center gap-4 border-t border-line py-3">
      <dt class="label flex-1">Version</dt>
      <dd class="font-mono text-xs text-ink">{EXT_VER}</dd>
    </div>

    {#if EXT_MODE}
      <div class="flex items-center gap-4 border-t border-line py-3">
        <dt class="label flex-1">Build</dt>
        <dd
          class="rounded-sm border border-ochre/40 bg-ochre/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ochre"
        >
          {EXT_MODE}
        </dd>
      </div>
    {/if}

    <div class="flex items-center gap-4 border-t border-line pt-3">
      <dt class="label flex-1">GitHub</dt>
      <dd class="text-sm font-medium">
        <a
          href={EXT_REPO}
          target="_blank"
          rel="noopener noreferrer"
          class="text-link hover:underline"
        >
          MithunWijayasiri/Tabitha
        </a>
      </dd>
    </div>
  </dl>
</Section>
