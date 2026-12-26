import type {
  Session,
  BrowserTab,
  QueryInfo,
  CompressOptions,
} from "@/core/types";
import browser from "webextension-polyfill";
import { baseUrl, tabAttr } from "@/core/constants/shared";
import { compress } from "@utils/compress";
import { decodeDiscardedUrl, isDiscardedUrl } from "@/core/utils/discardedUrl";

async function processTabs(
  rawTabs: BrowserTab[],
  options?: CompressOptions,
): Promise<BrowserTab[]> {
  const tabs: BrowserTab[] = [];

  for (const tab of rawTabs) {
    // Nothing to restore without an address.
    if (!tab.url) continue;

    // Decoded first: a lazy-restore stub is an extension page standing in for a real tab.
    if (isDiscardedUrl(tab.url))
      tab.url = decodeDiscardedUrl(tab.url)?.url ?? tab.url;

    if (tab.url.startsWith(baseUrl)) continue;

    tabs.push(tab);
  }

  const compressor = compress;
  if (compressor && options) {
    const compressed = new Map<string, Promise<string>>();

    await Promise.all(
      tabs.map(async (tab) => {
        const src = tab.favIconUrl;
        if (!src) return;

        let pending = compressed.get(src);
        if (!pending) {
          pending = compressor.icon(src, options);
          compressed.set(src, pending);
        }

        tab.favIconUrl = await pending;
      }),
    );
  }

  for (const tab of tabs) {
    for (const prop in tab) {
      if (!tabAttr.includes(prop)) delete tab[prop as keyof BrowserTab];
    }
  }

  return tabs;
}

export async function getTabs(
  queryInfo: QueryInfo = {},
  options?: CompressOptions,
): Promise<BrowserTab[]> {
  return processTabs(await browser.tabs.query(queryInfo), options);
}

/** `currentWindowOnly` reads the window hosting the calling page; background has none. */
export async function getSession(
  queryInfo: QueryInfo = {},
  currentWindowOnly = false,
  options?: CompressOptions,
) {
  const session: Session = {
    title: "Current Session",
    windows: [],
    windowsNumber: 0,
    id: "current",
    dateSaved: undefined,
    dateModified: undefined,
    tabsNumber: 0,
  };

  const windows = currentWindowOnly
    ? [await browser.windows.getCurrent()]
    : await browser.windows.getAll();

  if (!windows.length || !windows[0]) return session;

  const rawTabs = await browser.tabs.query(
    currentWindowOnly ? { ...queryInfo, windowId: windows[0].id } : queryInfo,
  );

  // windowId is stripped by processTabs because it is not in tabAttr.
  const windowIds = new Map<BrowserTab, number | undefined>();
  for (const tab of rawTabs) windowIds.set(tab, tab.windowId);

  const tabsByWindow = new Map<number | undefined, BrowserTab[]>();
  for (const tab of await processTabs(rawTabs, options)) {
    const windowId = windowIds.get(tab);
    let bucket = tabsByWindow.get(windowId);
    if (!bucket) {
      bucket = [];
      tabsByWindow.set(windowId, bucket);
    }
    bucket.push(tab);
  }

  for (const window of windows) {
    const tabs = tabsByWindow.get(window.id);
    if (!tabs?.length) continue;

    window.tabs = tabs;
    session.windows.push(window);
    session.tabsNumber += tabs.length;
  }

  session.windowsNumber = session.windows.length;

  return session;
}
