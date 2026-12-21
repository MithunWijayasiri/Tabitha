import type { Settings, Theme } from "@/core/types";
import { writable, type Readable } from "svelte/store";

const THEME_CACHE_KEY = "tabitha.theme";
const ACCENT_CACHE_KEY = "tabitha.accentColor";
const VALID_THEMES: readonly Theme[] = ["system", "light", "dark"];
const HEX_RE = /^#([0-9a-f]{6})$/i;

export type ResolvedTheme = "light" | "dark";

export interface AccentTokens {
  accent: string;
  accentFocus: string;
  accentSoft: string;
  accentContent: string;
}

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

function channelLuminance(byte: number): number {
  const s = byte / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;

  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = ((gn - bn) / delta) % 6;
    else if (max === gn) h = (bn - rn) / delta + 2;
    else h = (rn - gn) / delta + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  return [h, Math.round(s * 100), Math.round(l * 100)];
}

/**
 * Derives HSL CSS token triplets for a `#rrggbb` custom accent color, choosing
 * accessible contrast text automatically for both light and dark modes.
 */
export function deriveAccentTokens(
  hex: string,
  resolved: ResolvedTheme,
): AccentTokens | undefined {
  const match = HEX_RE.exec(hex.trim());
  if (!match) return undefined;

  const value = match[1]!;
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);

  const [h, s, l] = rgbToHsl(r, g, b);
  const softS = Math.min(s, 36);
  const softL = resolved === "dark" ? 17 : 90;

  const lum =
    0.2126 * channelLuminance(r) +
    0.7152 * channelLuminance(g) +
    0.0722 * channelLuminance(b);

  const contrastLight = (0.91 + 0.05) / (lum + 0.05);
  const contrastDark = (lum + 0.05) / (0.005 + 0.05);
  const darkContent = contrastDark > contrastLight;
  // Hover moves away from the content text so the hovered pair never loses contrast.
  const focusL = darkContent ? Math.min(l + 8, 92) : Math.max(l - 8, 8);

  return {
    accent: `${h} ${s}% ${l}%`,
    accentFocus: `${h} ${s}% ${focusL}%`,
    accentSoft: `${h} ${softS}% ${softL}%`,
    accentContent: darkContent ? "240 6% 6%" : "0 0% 96%",
  };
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

function readCachedAccent(): string {
  try {
    const raw = localStorage.getItem(ACCENT_CACHE_KEY) ?? "";
    return HEX_RE.test(raw) ? raw : "";
  } catch {
    return "";
  }
}

function writeCache(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}

function applyAccent(hex: string, resolved: ResolvedTheme) {
  const style = document.documentElement.style;
  const tokens = deriveAccentTokens(hex, resolved);

  if (!tokens) {
    style.removeProperty("--accent");
    style.removeProperty("--accent-focus");
    style.removeProperty("--accent-soft");
    style.removeProperty("--accent-content");
    return;
  }

  style.setProperty("--accent", tokens.accent);
  style.setProperty("--accent-focus", tokens.accentFocus);
  style.setProperty("--accent-soft", tokens.accentSoft);
  style.setProperty("--accent-content", tokens.accentContent);
}

/**
 * Syncs `data-theme` and custom accent variables on `<html>` with stored settings
 * and OS preference. Reads synchronous `localStorage` caches first to avoid flashes.
 */
export function bindTheme(
  store: Readable<Pick<Settings, "theme" | "accentColor">>,
  ready: Promise<unknown>,
) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  let activeMode: Theme = readCachedTheme();
  let activeAccent = readCachedAccent();

  function apply(mode: Theme, accent: string, persist: boolean) {
    activeMode = mode;
    activeAccent = accent;

    const resolved = resolveTheme(mode, media.matches);
    document.documentElement.dataset.theme = resolved;
    applyAccent(accent, resolved);
    resolvedTheme.set(resolved);

    if (persist) {
      writeCache(THEME_CACHE_KEY, mode);
      writeCache(ACCENT_CACHE_KEY, HEX_RE.test(accent) ? accent : "");
    }
  }

  apply(activeMode, activeAccent, false);

  media.addEventListener("change", () => {
    if (activeMode === "system") apply("system", activeAccent, false);
  });

  ready.finally(() => {
    store.subscribe((value) => {
      apply(value.theme ?? "system", value.accentColor ?? "", true);
    });
  });
}
