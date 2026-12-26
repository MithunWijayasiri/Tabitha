import { pageUrl } from "@/core/utils/extension";
import type { DiscardedParams } from "./decodeDiscardedUrl";

export { decodeDiscardedUrl, type DiscardedParams } from "./decodeDiscardedUrl";

export function encodeDiscardedUrl({ url, title, icon }: DiscardedParams) {
  const params = new URLSearchParams({ url });
  if (title) params.set("title", title);
  if (icon) params.set("icon", icon);
  return pageUrl("discarded", `?${params}`);
}

export function isDiscardedUrl(href: string) {
  return href.startsWith(pageUrl("discarded"));
}
