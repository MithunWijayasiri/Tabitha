<script lang="ts">
  import { tooltip } from "@/core/utils";

  export let name: string;
  export let hue: number;

  let className = "";
  export { className as class };
</script>

<span
  style:--tag-hue={hue}
  class="tag-color inline-block max-w-[10rem] truncate rounded px-2 py-1 text-center font-mono text-xs uppercase leading-none tracking-[0.08em] {className}"
  use:tooltip={{ title: name }}
>
  {name}
</span>
