import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserTab } from "@/core/types";
import { compressOptions } from "@/core/constants/shared";
import { getSession } from "./getSession";

const mocks = vi.hoisted(() => ({
  getAll: vi.fn(),
  getCurrent: vi.fn(),
  query: vi.fn(),
  compressIcon: vi.fn(),
}));

vi.mock("webextension-polyfill", () => ({
  default: {
    windows: { getAll: mocks.getAll, getCurrent: mocks.getCurrent },
    tabs: { query: mocks.query },
    runtime: { getURL: (path: string) => `chrome-extension://test/${path}` },
  },
}));

vi.mock("@utils/compress", () => ({
  compress: { icon: mocks.compressIcon },
}));

function openWindows(windows: Record<number, string[]>) {
  const allTabs = Object.entries(windows).flatMap(([id, tabUrls]) =>
    tabUrls.map((url) => ({ url, windowId: Number(id) }) as BrowserTab),
  );

  mocks.getAll.mockResolvedValue(
    Object.keys(windows).map((id) => ({ id: Number(id) })),
  );
  mocks.query.mockImplementation(
    async ({ windowId }: { windowId?: number } = {}) =>
      windowId === undefined
        ? allTabs
        : allTabs.filter((tab) => tab.windowId === windowId),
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
    mocks.query.mockResolvedValue([
      { url: "https://a.test", windowId: 1, favIconUrl },
    ]);

    const { windows } = await getSession();

    expect(windows[0]!.tabs![0]!.favIconUrl).toBe(favIconUrl);
  });

  it("reads only the calling page's window when asked", async () => {
    openWindows({ 1: ["https://a.test"], 2: ["https://b.test"] });
    mocks.getCurrent.mockResolvedValue({ id: 2 });

    expect(urls(await getSession({}, true))).toEqual([["https://b.test"]]);
    expect(mocks.query).toHaveBeenCalledWith({ windowId: 2 });
  });

  it("queries tabs once across multiple windows", async () => {
    openWindows({
      1: ["https://a.test"],
      2: ["https://b.test", "https://c.test"],
    });

    const session = await getSession();

    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(mocks.query).toHaveBeenCalledWith({});
    expect(urls(session)).toEqual([
      ["https://a.test"],
      ["https://b.test", "https://c.test"],
    ]);
    expect(session.windowsNumber).toBe(2);
    expect(session.tabsNumber).toBe(3);
  });

  it("returns an empty session without querying tabs when there are no windows", async () => {
    mocks.getAll.mockResolvedValue([]);

    const session = await getSession();

    expect(mocks.query).not.toHaveBeenCalled();
    expect(session.windows).toEqual([]);
    expect(session.windowsNumber).toBe(0);
    expect(session.tabsNumber).toBe(0);
  });

  it("deduplicates and compresses favicons concurrently when options are passed", async () => {
    const iconA = "data:image/png;base64,AAA";
    const iconB = "data:image/png;base64,BBB";

    mocks.getAll.mockResolvedValue([{ id: 1 }, { id: 2 }]);
    mocks.query.mockResolvedValue([
      { url: "https://a.test", windowId: 1, favIconUrl: iconA },
      { url: "https://b.test", windowId: 1, favIconUrl: iconB },
      { url: "https://c.test", windowId: 2, favIconUrl: iconA },
      { url: "https://d.test", windowId: 2, favIconUrl: iconB },
      { url: "https://e.test", windowId: 2 },
    ]);

    const resolvers: Array<() => void> = [];
    let inFlight = 0;
    let maxInFlight = 0;

    mocks.compressIcon.mockImplementation(
      (src: string) =>
        new Promise<string>((resolve) => {
          inFlight += 1;
          maxInFlight = Math.max(maxInFlight, inFlight);
          resolvers.push(() => {
            inFlight -= 1;
            resolve(`compressed:${src}`);
          });
        }),
    );

    const pending = getSession({}, false, compressOptions);

    await vi.waitFor(() => expect(resolvers).toHaveLength(2));
    expect(mocks.compressIcon).toHaveBeenCalledTimes(2);
    expect(mocks.compressIcon).toHaveBeenCalledWith(iconA, compressOptions);
    expect(mocks.compressIcon).toHaveBeenCalledWith(iconB, compressOptions);
    expect(maxInFlight).toBe(2);

    for (const finish of resolvers) finish();

    const { windows } = await pending;

    expect(windows[0]!.tabs!.map((tab) => tab.favIconUrl)).toEqual([
      `compressed:${iconA}`,
      `compressed:${iconB}`,
    ]);
    expect(windows[1]!.tabs!.map((tab) => tab.favIconUrl)).toEqual([
      `compressed:${iconA}`,
      `compressed:${iconB}`,
      undefined,
    ]);
  });

  it("skips favicon compression when options are omitted", async () => {
    const iconA = "data:image/png;base64,AAA";

    mocks.getAll.mockResolvedValue([{ id: 1 }]);
    mocks.query.mockResolvedValue([
      { url: "https://a.test", windowId: 1, favIconUrl: iconA },
    ]);

    const { windows } = await getSession();

    expect(mocks.compressIcon).not.toHaveBeenCalled();
    expect(windows[0]!.tabs![0]!.favIconUrl).toBe(iconA);
  });
});
