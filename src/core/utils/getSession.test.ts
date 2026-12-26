import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserTab } from "@/core/types";
import { getSession } from "./getSession";

const mocks = vi.hoisted(() => ({
  getAll: vi.fn(),
  getCurrent: vi.fn(),
  query: vi.fn(),
}));

vi.mock("webextension-polyfill", () => ({
  default: {
    windows: { getAll: mocks.getAll, getCurrent: mocks.getCurrent },
    tabs: { query: mocks.query },
    runtime: { getURL: (path: string) => `chrome-extension://test/${path}` },
  },
}));

function openWindows(windows: Record<number, string[]>) {
  mocks.getAll.mockResolvedValue(
    Object.keys(windows).map((id) => ({ id: Number(id) })),
  );
  mocks.query.mockImplementation(async ({ windowId }: { windowId: number }) =>
    windows[windowId]!.map((url) => ({ url }) as BrowserTab),
  );
}

const urls = ({ windows }: Awaited<ReturnType<typeof getSession>>) =>
  windows.map((window) => window.tabs?.map((tab) => tab.url));

beforeEach(() => vi.resetAllMocks());

describe("getSession", () => {
  it("skips extension pages but keeps the tab behind a lazy-restore stub", async () => {
    openWindows({
      1: [
        "https://a.test",
        "chrome-extension://test/src/popup/index.html?tab=true",
        "chrome-extension://test/src/discarded/index.html?url=https%3A%2F%2Fb.test",
      ],
    });

    const session = await getSession();

    expect(urls(session)).toEqual([["https://a.test", "https://b.test"]]);
    expect(session.tabsNumber).toBe(2);
  });

  it("drops windows left without tabs before counting", async () => {
    openWindows({
      1: [],
      2: ["chrome-extension://test/src/options/index.html"],
      3: ["https://a.test"],
    });

    const session = await getSession();

    expect(urls(session)).toEqual([["https://a.test"]]);
    expect(session.windowsNumber).toBe(1);
  });

  it("leaves out tabs without an address", async () => {
    openWindows({ 1: ["", "https://a.test"], 2: [""] });

    const session = await getSession();

    expect(urls(session)).toEqual([["https://a.test"]]);
    expect(session.tabsNumber).toBe(1);
  });

  it("keeps favicons as they are", async () => {
    const favIconUrl = "https://a.test/favicon.ico";

    mocks.getAll.mockResolvedValue([{ id: 1 }]);
    mocks.query.mockResolvedValue([{ url: "https://a.test", favIconUrl }]);

    const { windows } = await getSession();

    expect(windows[0]!.tabs![0]!.favIconUrl).toBe(favIconUrl);
  });

  it("reads only the calling page's window when asked", async () => {
    openWindows({ 1: ["https://a.test"], 2: ["https://b.test"] });
    mocks.getCurrent.mockResolvedValue({ id: 2 });

    expect(urls(await getSession({}, true))).toEqual([["https://b.test"]]);
  });
});
