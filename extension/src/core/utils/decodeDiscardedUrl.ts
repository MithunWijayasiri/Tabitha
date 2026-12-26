export interface DiscardedParams {
  url: string;
  title?: string;
  icon?: string;
}

export function decodeDiscardedUrl(href: string): DiscardedParams | undefined {
  try {
    const params = new URLSearchParams(new URL(href).search);
    const url = params.get("url");
    if (!url) return undefined;
    return {
      url,
      title: params.get("title") ?? undefined,
      icon: params.get("icon") ?? undefined,
    };
  } catch {
    return undefined;
  }
}
