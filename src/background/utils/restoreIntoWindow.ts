import type { BrowserTab, BrowserWindow } from "@/core/types";

export interface RestoreIntoWindowResult {
  openedTabs: number;
  skippedWindows: number;
  skippedTabs: number;
}

export function partitionRestorableWindows(
  windows: BrowserWindow[],
  targetIncognito: boolean,
): {
  tabs: BrowserTab[];
  skippedWindows: number;
  skippedTabs: number;
} {
  const tabs: BrowserTab[] = [];
  let skippedWindows = 0;
  let skippedTabs = 0;

  for (const win of windows) {
    const winTabs = win.tabs ?? [];

    if (!winTabs.length) continue;

    if (Boolean(win.incognito) !== targetIncognito) {
      skippedWindows++;
      skippedTabs += winTabs.length;
      continue;
    }

    tabs.push(...winTabs);
  }

  return { tabs, skippedWindows, skippedTabs };
}
