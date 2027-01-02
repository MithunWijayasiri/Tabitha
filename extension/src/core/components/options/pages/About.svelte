<script lang="ts">
  import { Row, Section } from "@/core/components";
  import { EXT_NAME, EXT_VER, EXT_MODE, EXT_REPO } from "@/core/constants";
</script>

<Section>
  <Row title="Extension">
    <span class="text-base text-ink-muted">{EXT_NAME}</span>
  </Row>

  <Row title="Version">
    <span class="font-mono text-sm text-ink-muted">{EXT_VER}</span>
  </Row>

  {#if EXT_MODE}
    <Row title="Build">
      <span
        class="rounded border border-ochre/40 bg-ochre/10 px-2 py-1 font-mono text-sm font-semibold text-ochre"
      >
        {EXT_MODE}
      </span>
    </Row>
  {/if}

  <Row title="GitHub">
    <a
      href={EXT_REPO}
      target="_blank"
      rel="noopener noreferrer"
      class="text-base font-medium text-link hover:underline"
    >
      MithunWijayasiri/Tabitha
    </a>
  </Row>
</Section>
