import type { Settings, Theme } from "@/core/types";
import { writable, type Readable } from "svelte/store";

const THEME_CACHE_KEY = "tabitha.theme";
const VALID_THEMES: readonly Theme[] = ["system", "light", "dark"];

export type ResolvedTheme = "light" | "dark";

export const resolvedTheme = writable<ResolvedTheme>("light");

export function resolveTheme(
  theme: Theme,
  prefersDark: boolean,
): ResolvedTheme {
  if (theme === "dark") return "dark";
  if (theme === "light") return "light";
  return prefersDark ? "dark" : "light";
}

export function nextTheme(theme: Theme): Theme {
  const index = VALID_THEMES.indexOf(theme);
  return VALID_THEMES[(index + 1) % VALID_THEMES.length]!;
}

function readCachedTheme(): Theme {
  try {
    const raw = localStorage.getItem(THEME_CACHE_KEY);
    if (raw && VALID_THEMES.includes(raw as Theme)) return raw as Theme;
  } catch {
    // Ignore storage access errors in restricted contexts.
  }

  return "system";
}

function writeCachedTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_CACHE_KEY, theme);
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}

/**
 * Syncs `data-theme` on `<html>` with the user's theme setting and OS preference.
 * Reads a synchronous `localStorage` cache first so popup/options paint without flashing.
 */
export function bindTheme(
  store: Readable<Pick<Settings, "theme">>,
  ready: Promise<unknown>,
) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  let activeMode: Theme = readCachedTheme();

  function apply(mode: Theme, persist: boolean) {
    activeMode = mode;

    const resolved = resolveTheme(mode, media.matches);
    document.documentElement.dataset.theme = resolved;
    resolvedTheme.set(resolved);

    if (persist) writeCachedTheme(mode);
  }

  apply(activeMode, false);

  media.addEventListener("change", () => {
    if (activeMode === "system") apply("system", false);
  });

  ready.finally(() => {
    store.subscribe((value) => {
      apply(value.theme ?? "system", true);
    });
  });
}
