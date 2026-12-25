import { describe, expect, it, vi } from "vitest";
import type { BrowserTab } from "@/core/types";
import { createTab } from "./browser";

const create = vi.hoisted(() => vi.fn());

vi.mock("webextension-polyfill", () => ({
  default: {
    // getBrowserInfo marks the run as Firefox.
    runtime: { getURL: (path: string) => path, getBrowserInfo: vi.fn() },
    tabs: { create },
  },
}));

describe("createTab on Firefox", () => {
  const tab = {
    url: "https://a.test",
    title: "A",
    active: false,
  } as BrowserTab;

  it("creates an inactive tab unloaded", async () => {
    await createTab(tab, undefined, true);

    expect(create).toHaveBeenLastCalledWith(
      expect.objectContaining({ discarded: true, title: "A" }),
    );
  });

  it("never asks for a pinned tab unloaded", async () => {
    await createTab({ ...tab, pinned: true }, undefined, true);

    expect(create.mock.lastCall![0]).toHaveProperty("pinned", true);
    expect(create.mock.lastCall![0]).not.toHaveProperty("discarded");
    expect(create.mock.lastCall![0]).not.toHaveProperty("title");
  });
});
