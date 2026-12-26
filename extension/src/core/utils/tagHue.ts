import type { Settings } from "@/core/types";
import { tagHues } from "@/core/constants/shared";

/** Hue of `name`; a tag not in `tags` yet gets the palette hue the fewest tags use. */
export function tagHue(tags: Settings["tags"], name: string) {
  if (Object.hasOwn(tags, name)) return tags[name]!;

  const taken = Object.values(tags);
  const uses = (hue: number) => taken.filter((other) => other === hue).length;

  return tagHues.reduce((best, hue) => (uses(hue) < uses(best) ? hue : best));
}
