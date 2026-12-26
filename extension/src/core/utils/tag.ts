import { get } from "svelte/store";
import { settings } from "@/core/state";
import { tagHue } from "./tagHue";

export function addTag(name: string) {
  const { tags } = get(settings);

  settings.changeSetting("tags", { ...tags, [name]: tagHue(tags, name) });
}
