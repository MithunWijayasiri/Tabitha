import { describe, expect, it } from "vitest";
import type { BrowserTab, BrowserWindow } from "@/core/types";
import { partitionRestorableWindows } from "./restoreIntoWindow";

const makeTab = (index: number, incognito = false): BrowserTab => ({
  index,
  title: `Tab ${index}`,
  url: `https://example.com/${index}`,
  highlighted: false,
  active: index === 0,
  pinned: false,
  incognito,
});

const makeWindow = (incognito: boolean, count: number): BrowserWindow => ({
  focused: false,
  incognito,
  alwaysOnTop: false,
  tabs: Array.from({ length: count }, (_, i) => makeTab(i, incognito)),
});

describe("partitionRestorableWindows", () => {
  it("keeps normal windows and skips private windows when target is normal", () => {
    const result = partitionRestorableWindows(
      [makeWindow(false, 2), makeWindow(true, 3), makeWindow(false, 1)],
      false,
    );

    expect(result.tabs).toHaveLength(3);
    expect(result.skippedWindows).toBe(1);
    expect(result.skippedTabs).toBe(3);
  });

  it("keeps private windows and skips normal windows when target is private", () => {
    const result = partitionRestorableWindows(
      [makeWindow(false, 2), makeWindow(true, 4)],
      true,
    );

    expect(result.tabs).toHaveLength(4);
    expect(result.skippedWindows).toBe(1);
    expect(result.skippedTabs).toBe(2);
  });

  it("ignores empty windows when counting skipped windows", () => {
    const result = partitionRestorableWindows(
      [makeWindow(true, 0), makeWindow(false, 2)],
      false,
    );

    expect(result.tabs).toHaveLength(2);
    expect(result.skippedWindows).toBe(0);
    expect(result.skippedTabs).toBe(0);
  });
});
